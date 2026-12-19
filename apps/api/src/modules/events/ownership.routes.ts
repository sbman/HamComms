import { eventTransferSchema, reasonSchema, type TransferOffer } from '@hamcomms/shared';
import { and, asc, eq, isNull, ne, or } from 'drizzle-orm';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { requireActor } from '../../auth/auth.hooks.ts';
import { can, type Actor } from '../../auth/permissions.ts';
import { events, eventTransfers, groups, users, type Event } from '../../db/schema/index.ts';
import {
  eventSuspensionEmail,
  transferAnsweredEmail,
  transferOfferedEmail,
} from '../../email/templates/role-emails.ts';
import { recordAudit } from '../../lib/audit.ts';
import type { RouteDeps } from '../../lib/deps.ts';
import { AppError, conflict, errorResponseSchema, forbidden, notFound } from '../../lib/errors.ts';
import { getSettings } from '../settings/settings.repository.ts';
import { archivedEvent, eventAdministrators, idParams, loadEvent } from './events.service.ts';

const ok = z.object({ ok: z.literal(true) });
const errors = {
  400: errorResponseSchema,
  403: errorResponseSchema,
  404: errorResponseSchema,
  409: errorResponseSchema,
};

const personSchema = z.object({
  id: z.string(),
  fullName: z.string(),
  callsign: z.string().nullable(),
});

const offerSchema = z.object({
  id: z.string(),
  event: z.object({ id: z.string(), name: z.string(), startDate: z.string() }),
  offeredBy: z.string().nullable(),
  createdAt: z.string(),
});

/**
 * Can run events: an Event Administrator or an Administrator (FR-1.20), with
 * an active account. The rights themselves are checked when they act.
 */
const runsEvents = or(eq(users.isEventAdmin, true), eq(users.isAdmin, true));
const activeEventAdmin = (id: string) =>
  and(eq(users.id, id), runsEvents, isNull(users.archivedAt), isNull(users.deactivatedAt));

/**
 * Who owns an event and whether it is visible: archiving by its Event
 * Administrator (FR-1.18, FR-15.1), transfers to another Event Administrator
 * (FR-4.16) and suspension by Administrators (FR-4.17).
 */
export const eventOwnershipRoutes: FastifyPluginAsyncZod<RouteDeps> = async (
  app,
  { db, config, sendEmail },
) => {
  const eventUrl = (id: string) => new URL(`/events/${id}`, config.APP_URL).toString();

  /** The event, for a transfer by its Event Administrator or an Administrator. */
  async function loadForTransfer(actor: Actor, id: string): Promise<Event> {
    const event = await loadEvent(db, actor, id);
    if (!can.transferEvent(actor, event.id))
      throw forbidden('Only the event’s Event Administrator or an Administrator can transfer it.');
    if (event.archivedAt) throw archivedEvent();
    return event;
  }

  app.put(
    '/:id/archived',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['events'],
        summary: 'Archive or unarchive one of your events (FR-1.18, FR-15.1, FR-15.3, FR-15.8)',
        params: idParams,
        body: z.object({ archived: z.boolean() }),
        response: { 200: ok, ...errors },
      },
    },
    async (request) => {
      const actor = requireActor(request);
      const event = await loadEvent(db, actor, request.params.id);
      if (!can.administerEvent(actor, event.id))
        throw forbidden('Only the event’s Event Administrator can archive it.');
      const { archived } = request.body;
      if ((event.archivedAt !== null) === archived) return { ok: true as const };
      await db.transaction(async (tx) => {
        await tx
          .update(events)
          .set({ archivedAt: archived ? new Date() : null })
          .where(eq(events.id, event.id));
        await recordAudit(tx, actor, {
          action: archived ? 'archive' : 'unarchive',
          entityType: 'event',
          entityId: event.id,
          label: event.name,
        });
      });
      return { ok: true as const };
    },
  );

  app.put(
    '/:id/reports-shared',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['events'],
        summary:
          'Share the event’s after-action reports with all members, or only its team and group (FR-13.5)',
        params: idParams,
        body: z.object({ shared: z.boolean() }),
        response: { 200: ok, ...errors },
      },
    },
    async (request) => {
      const actor = requireActor(request);
      // FR-15.6: archived and ownerless events stay read-only.
      const event = await loadEvent(db, actor, request.params.id, { write: true });
      if (!can.administerEvent(actor, event.id))
        throw forbidden('Only the event’s Event Administrator can share its reports.');
      if (event.reportsShared === request.body.shared) return { ok: true as const };
      await db
        .update(events)
        .set({ reportsShared: request.body.shared })
        .where(eq(events.id, event.id));
      await recordAudit(db, actor, {
        action: 'update',
        entityType: 'event',
        entityId: event.id,
        label: event.name,
        changes: { reportsShared: [event.reportsShared, request.body.shared] },
      });
      return { ok: true as const };
    },
  );

  app.get(
    '/:id/transfer-candidates',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['events'],
        summary: 'Event Administrators this event can be offered to (FR-4.16)',
        params: idParams,
        response: { 200: z.object({ candidates: z.array(personSchema) }), ...errors },
      },
    },
    async (request) => {
      const event = await loadForTransfer(requireActor(request), request.params.id);
      const candidates = await db
        .select({ id: users.id, fullName: users.fullName, callsign: users.callsign })
        .from(users)
        .where(
          and(
            runsEvents,
            isNull(users.archivedAt),
            isNull(users.deactivatedAt),
            event.ownerId ? ne(users.id, event.ownerId) : undefined,
          ),
        )
        .orderBy(asc(users.fullName));
      return { candidates };
    },
  );

  app.put(
    '/:id/transfer',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['events'],
        summary: 'Offer the event to another Event Administrator, who must accept (FR-4.16)',
        params: idParams,
        body: eventTransferSchema,
        response: { 200: ok, ...errors },
      },
    },
    async (request) => {
      const actor = requireActor(request);
      const event = await loadForTransfer(actor, request.params.id);
      const { toUserId } = request.body;
      if (toUserId === event.ownerId) throw conflict('They already run this event.');
      const [recipient] = await db.select().from(users).where(activeEventAdmin(toUserId));
      if (!recipient) {
        const message = 'Choose an Event Administrator.';
        throw new AppError(400, 'VALIDATION_ERROR', message, { toUserId: message });
      }
      // One open offer per event: a new one replaces the old.
      await db.transaction(async (tx) => {
        await tx.delete(eventTransfers).where(eq(eventTransfers.eventId, event.id));
        await tx
          .insert(eventTransfers)
          .values({ eventId: event.id, toUserId: recipient.id, offeredBy: actor.userId });
        await recordAudit(tx, actor, {
          action: 'update',
          entityType: 'event',
          entityId: event.id,
          label: event.name,
          changes: { transferOfferedTo: recipient.fullName },
        });
      });
      await sendEmail({
        to: recipient.email,
        ...transferOfferedEmail({
          eventName: event.name,
          offeredBy: actor.fullName,
          url: new URL('/events/mine', config.APP_URL).toString(),
        }),
      });
      return { ok: true as const };
    },
  );

  app.delete(
    '/:id/transfer',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['events'],
        summary: 'Withdraw an offer to transfer the event (FR-4.16)',
        params: idParams,
        response: { 200: ok, ...errors },
      },
    },
    async (request) => {
      const actor = requireActor(request);
      const event = await loadForTransfer(actor, request.params.id);
      const removed = await db
        .delete(eventTransfers)
        .where(eq(eventTransfers.eventId, event.id))
        .returning({ id: eventTransfers.id });
      if (removed.length > 0)
        await recordAudit(db, actor, {
          action: 'update',
          entityType: 'event',
          entityId: event.id,
          label: event.name,
          changes: { transferWithdrawn: true },
        });
      return { ok: true as const };
    },
  );

  app.put(
    '/:id/owner-group',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['events'],
        summary:
          'Hand the event to a group you manage; all its Group Managers then run it (FR-4.16, FR-17.10)',
        params: idParams,
        body: z.object({ groupId: z.uuid() }),
        response: { 200: ok, ...errors },
      },
    },
    async (request) => {
      const actor = requireActor(request);
      const event = await loadEvent(db, actor, request.params.id, { write: true });
      if (!can.administerEvent(actor, event.id))
        throw forbidden('Only the event’s Event Administrator can hand it to a group.');
      const { groupId } = request.body;
      const [group] = await db.select().from(groups).where(eq(groups.id, groupId));
      if (!group || group.suspendedAt || !can.manageGroup(actor, groupId)) {
        const message = 'Choose a group you manage.';
        throw new AppError(400, 'VALIDATION_ERROR', message, { groupId: message });
      }
      if (event.ownerGroupId === groupId) return { ok: true as const };
      await db.transaction(async (tx) => {
        await tx
          .update(events)
          .set({ ownerId: null, ownerGroupId: groupId })
          .where(eq(events.id, event.id));
        await tx.delete(eventTransfers).where(eq(eventTransfers.eventId, event.id));
        await recordAudit(tx, actor, {
          action: 'transfer',
          entityType: 'event',
          entityId: event.id,
          label: event.name,
          changes: { ownerGroup: group.name },
        });
      });
      return { ok: true as const };
    },
  );

  app.get(
    '/transfer-offers',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['events'],
        summary: 'Events offered to you (FR-4.16)',
        response: { 200: z.object({ offers: z.array(offerSchema) }) },
      },
    },
    async (request): Promise<{ offers: TransferOffer[] }> => {
      const actor = requireActor(request);
      const rows = await db
        .select({
          id: eventTransfers.id,
          eventId: events.id,
          name: events.name,
          startDate: events.startDate,
          offeredBy: users.fullName,
          createdAt: eventTransfers.createdAt,
        })
        .from(eventTransfers)
        .innerJoin(events, eq(events.id, eventTransfers.eventId))
        .leftJoin(users, eq(users.id, eventTransfers.offeredBy))
        .where(and(eq(eventTransfers.toUserId, actor.userId), isNull(events.archivedAt)))
        .orderBy(asc(events.startDate));
      return {
        offers: rows.map((r) => ({
          id: r.id,
          event: { id: r.eventId, name: r.name, startDate: r.startDate },
          offeredBy: r.offeredBy,
          createdAt: r.createdAt.toISOString(),
        })),
      };
    },
  );

  /** Accepts or declines the offer of an event made to the actor. */
  async function answer(actor: Actor, eventId: string, accept: boolean) {
    if (accept && !actor.isEventAdmin)
      throw forbidden(
        'Only Event Administrators can take over an event. Check two-step sign-in and the agreement in your profile.',
      );
    const result = await db.transaction(async (tx) => {
      // Lock the event, so two answers or a second offer can't race (TR-4.6).
      const [event] = await tx.select().from(events).where(eq(events.id, eventId)).for('update');
      const [offer] = await tx
        .select()
        .from(eventTransfers)
        .where(and(eq(eventTransfers.eventId, eventId), eq(eventTransfers.toUserId, actor.userId)));
      if (!event || !offer)
        throw notFound('That offer was withdrawn or has already been answered.');
      if (event.archivedAt) throw archivedEvent();
      await tx.delete(eventTransfers).where(eq(eventTransfers.id, offer.id));
      const previous = await eventAdministrators(tx, event);
      const [previousGroup] = event.ownerGroupId
        ? await tx
            .select({ name: groups.name })
            .from(groups)
            .where(eq(groups.id, event.ownerGroupId))
        : [];
      if (accept) {
        await tx
          .update(events)
          .set({ ownerId: actor.userId, ownerGroupId: null })
          .where(eq(events.id, event.id));
        await recordAudit(tx, actor, {
          action: 'transfer',
          entityType: 'event',
          entityId: event.id,
          label: event.name,
          changes: {
            owner: [previousGroup?.name ?? previous[0]?.fullName ?? null, actor.fullName],
          },
        });
      } else {
        await recordAudit(tx, actor, {
          action: 'update',
          entityType: 'event',
          entityId: event.id,
          label: event.name,
          changes: { transferDeclined: actor.fullName },
        });
      }
      const [offerer] = offer.offeredBy
        ? await tx.select({ email: users.email }).from(users).where(eq(users.id, offer.offeredBy))
        : [];
      return { event, notify: [...new Set([offerer?.email, ...previous.map((p) => p.email)])] };
    });
    for (const to of result.notify) {
      if (!to || to === actor.email) continue;
      await sendEmail({
        to,
        ...transferAnsweredEmail({
          eventName: result.event.name,
          recipient: actor.fullName,
          accepted: accept,
          url: eventUrl(result.event.id),
        }),
      });
    }
  }

  app.post(
    '/:id/transfer/accept',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['events'],
        summary: 'Accept an event offered to you; you become its Event Administrator (FR-4.16)',
        params: idParams,
        response: { 200: ok, ...errors },
      },
    },
    async (request) => {
      await answer(requireActor(request), request.params.id, true);
      return { ok: true as const };
    },
  );

  app.post(
    '/:id/transfer/decline',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['events'],
        summary: 'Decline an event offered to you (FR-4.16)',
        params: idParams,
        response: { 200: ok, ...errors },
      },
    },
    async (request) => {
      await answer(requireActor(request), request.params.id, false);
      return { ok: true as const };
    },
  );

  /** Suspends the event, or lifts the suspension, and tells its Event Administrator. */
  async function setSuspension(actor: Actor, id: string, reason: string | null) {
    if (!can.superviseEvents(actor)) throw forbidden('Only Administrators can suspend events.');
    const event = await loadEvent(db, actor, id);
    if (event.archivedAt) throw archivedEvent();
    const suspended = reason !== null;
    if (!suspended && event.suspendedAt === null) return;
    await db.transaction(async (tx) => {
      await tx
        .update(events)
        .set({ suspendedAt: suspended ? new Date() : null, suspensionReason: reason })
        .where(eq(events.id, event.id));
      await recordAudit(tx, actor, {
        action: suspended ? 'suspend' : 'unsuspend',
        entityType: 'event',
        entityId: event.id,
        label: event.name,
        ...(reason ? { changes: { reason } } : {}),
      });
    });
    const { organizationName } = await getSettings(db);
    for (const administrator of await eventAdministrators(db, event))
      await sendEmail({
        to: administrator.email,
        ...eventSuspensionEmail({
          organizationName,
          eventName: event.name,
          suspended,
          ...(reason ? { reason } : {}),
          url: eventUrl(event.id),
        }),
      });
  }

  app.put(
    '/:id/suspension',
    {
      config: { access: 'admin' },
      schema: {
        tags: ['events'],
        summary:
          'Suspend an event: hidden from all but its managers and Administrators; the reason is emailed to its Event Administrator (FR-4.17)',
        params: idParams,
        body: reasonSchema,
        response: { 200: ok, ...errors },
      },
    },
    async (request) => {
      await setSuspension(requireActor(request), request.params.id, request.body.reason);
      return { ok: true as const };
    },
  );

  app.delete(
    '/:id/suspension',
    {
      config: { access: 'admin' },
      schema: {
        tags: ['events'],
        summary: 'Lift an event’s suspension (FR-4.17)',
        params: idParams,
        response: { 200: ok, ...errors },
      },
    },
    async (request) => {
      await setSuspension(requireActor(request), request.params.id, null);
      return { ok: true as const };
    },
  );
};
