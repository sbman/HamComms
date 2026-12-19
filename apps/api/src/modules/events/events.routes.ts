import {
  callsignSchema,
  EVENT_DOCUMENT_KINDS,
  EVENT_STATUSES,
  eventContactSchema,
  eventCopySchema,
  eventCreateSchema,
  eventDocumentSchema,
  eventSchema,
  eventSearchSchema,
  utcToZoned,
  zonedToUtc,
} from '@hamcomms/shared';
import { and, asc, eq, inArray, isNull, or, sql } from 'drizzle-orm';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { requireActor } from '../../auth/auth.hooks.ts';
import { can, managedEventIds, type Actor } from '../../auth/permissions.ts';
import type { Database } from '../../db/client.ts';
import {
  files,
  eventContacts,
  eventFrequencies,
  eventRoles,
  events,
  eventTypes,
  groups,
  invitations,
  stationGear,
  stations,
  users,
  type Event,
} from '../../db/schema/index.ts';
import { coordinatorAppointedEmail } from '../../email/templates/event-emails.ts';
import { eventUpdateEmail } from '../../email/templates/staffing-emails.ts';
import { diff, recordAudit } from '../../lib/audit.ts';
import type { RouteDeps } from '../../lib/deps.ts';
import { AppError, errorResponseSchema, forbidden, notFound } from '../../lib/errors.ts';
import { sanitizeRichText } from '../../lib/sanitize.ts';
import { getSettings } from '../settings/settings.repository.ts';
import { notifyGroupsOfOpening } from '../groups/groups.service.ts';
import { assignedPeople } from '../staffing/staffing.service.ts';
import {
  idParams,
  listEvents,
  type Origin,
  loadAdministeredEvent,
  loadManagedEvent,
  loadEvent,
  eventDetail,
  eventDetailSchema,
  eventHistoryCount,
  eventSummarySchema,
} from './events.service.ts';

const ok = z.object({ ok: z.literal(true) });
const created = z.object({ id: z.string() });
const errors = {
  400: errorResponseSchema,
  403: errorResponseSchema,
  404: errorResponseSchema,
  409: errorResponseSchema,
};
const userParams = z.object({ id: z.uuid(), userId: z.uuid() });
const contactParams = z.object({ id: z.uuid(), contactId: z.uuid() });

const CANCEL_MESSAGE = 'Only the event’s Event Administrator can cancel it or bring it back.';
const onlyOwnerCancels = () =>
  new AppError(403, 'FORBIDDEN', CANCEL_MESSAGE, { status: CANCEL_MESSAGE });

/** Event details that matter to assigned operators, described when they change (FR-11.6). */
type EventChangeFields = Pick<
  z.output<typeof eventSchema>,
  'name' | 'startDate' | 'endDate' | 'timeZone' | 'venue' | 'status'
>;

function eventChanges(before: Event, after: EventChangeFields): string[] {
  const changes: string[] = [];
  if (before.name !== after.name) changes.push(`The event is now called ${after.name}.`);
  if (before.startDate !== after.startDate || before.endDate !== after.endDate)
    changes.push(
      after.startDate === after.endDate
        ? `The event date is now ${after.startDate}.`
        : `The event dates are now ${after.startDate} to ${after.endDate}.`,
    );
  if (before.timeZone !== after.timeZone)
    changes.push(`The event time zone is now ${after.timeZone}.`);
  if (before.venue !== after.venue) changes.push(`The venue is now ${after.venue ?? 'not given'}.`);
  if (before.status !== after.status && after.status === 'cancelled')
    changes.push('The event has been cancelled.');
  if (before.status === 'cancelled' && after.status !== 'cancelled')
    changes.push('The event is no longer cancelled.');
  return changes;
}

/** Moves a UTC instant by whole days on the event's wall clock (keeps 06:00 at 06:00). */
function shiftDays(instant: Date, days: number, timeZone: string): Date {
  const local = utcToZoned(instant, timeZone);
  const date = new Date(`${local.slice(0, 10)}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return zonedToUtc(`${date.toISOString().slice(0, 10)}${local.slice(10)}`, timeZone);
}

const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

/** FR-4.13: an event type from the list; a retired one only if the event already has it. */
async function checkEventType(db: Database, eventTypeId: string, current?: string) {
  const [type] = await db.select().from(eventTypes).where(eq(eventTypes.id, eventTypeId));
  if (!type || (type.archivedAt && type.id !== current)) {
    const message = 'Choose the kind of event from the list.';
    throw new AppError(400, 'VALIDATION_ERROR', message, { eventTypeId: message });
  }
}

async function nameOf(db: Database, userId: string) {
  const [u] = await db.select({ fullName: users.fullName }).from(users).where(eq(users.id, userId));
  return u?.fullName ?? userId;
}

async function requireActiveUser(db: Database, userId: string, kind: 'operator' | 'organizer') {
  const [user] = await db
    .select()
    .from(users)
    .where(
      and(
        eq(users.id, userId),
        eq(users.kind, kind),
        isNull(users.archivedAt),
        isNull(users.deactivatedAt),
      ),
    );
  if (!user)
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      kind === 'operator' ? 'Choose an active operator.' : 'Choose an active Event Organizer.',
    );
  return user;
}

/** Events (FR-4), their contacts, documents and role holders (FR-1.5–1.12). */
export const eventRoutes: FastifyPluginAsyncZod<RouteDeps> = async (app, deps) => {
  const { db, config, storage, sendEmail } = deps;

  /** FR-17.10, FR-4.19: a group the actor manages, and not suspended. */
  async function checkManagedGroup(actor: Actor, groupId: string, field: string) {
    const [group] = await db.select().from(groups).where(eq(groups.id, groupId));
    if (!group || !can.manageGroup(actor, groupId) || group.suspendedAt) {
      const message = 'Choose a group you manage.';
      throw new AppError(400, 'VALIDATION_ERROR', message, { [field]: message });
    }
  }

  /**
   * FR-4.18, FR-4.19: the group for Group visibility, which must be one the
   * actor manages unless it is unchanged; none for other visibilities.
   */
  async function checkVisibility(
    actor: Actor,
    input: { visibility: string; visibleGroupId: string | null },
    current: string | null = null,
  ): Promise<string | null> {
    if (input.visibility !== 'group') return null;
    if (input.visibleGroupId !== current)
      await checkManagedGroup(actor, input.visibleGroupId!, 'visibleGroupId');
    return input.visibleGroupId;
  }

  app.get(
    '/',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['events'],
        summary:
          'Events the signed-in user can see (FR-4.9), searched and sorted (FR-19.1, FR-19.2); with archived=true, the archived events they may open (FR-15.4)',
        querystring: eventSearchSchema,
        response: {
          200: z.object({
            events: z.array(eventSummarySchema),
            /** Whether distances were measured: from home, a chosen place, or not at all. */
            origin: z.enum(['home', 'place']).nullable(),
          }),
        },
      },
    },
    async (request) => {
      const actor = requireActor(request);
      const { near } = request.query;
      let origin: Origin | null = null;
      if (near === 'home') {
        const [me] = await db
          .select({ latitude: users.homeLatitude, longitude: users.homeLongitude })
          .from(users)
          .where(eq(users.id, actor.userId));
        if (me?.latitude != null && me.longitude != null)
          origin = { latitude: me.latitude, longitude: me.longitude };
      } else if (near) {
        const [latitude, longitude] = near.split(',').map(Number) as [number, number];
        origin = { latitude, longitude };
      }
      return {
        events: await listEvents(db, actor, request.query, origin),
        origin: origin ? (near === 'home' ? ('home' as const) : ('place' as const)) : null,
      };
    },
  );

  app.post(
    '/',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['events'],
        summary:
          'Create an event, owned by its creator or a group they manage (FR-4.1, FR-1.18, FR-17.10)',
        body: eventCreateSchema,
        response: { 201: created, ...errors },
      },
    },
    async (request, reply) => {
      const actor = requireActor(request);
      if (!can.createEvents(actor)) throw forbidden('Only Event Administrators can create events.');
      await checkEventType(db, request.body.eventTypeId);
      const { ownerGroupId, ...fields } = request.body;
      if (ownerGroupId) await checkManagedGroup(actor, ownerGroupId, 'ownerGroupId');
      const visibleGroupId = await checkVisibility(actor, fields);
      const [event] = await db
        .insert(events)
        .values({
          ...fields,
          visibleGroupId,
          // TR-4.5: a person or a group owns it, never both.
          ownerId: ownerGroupId ? null : actor.userId,
          ownerGroupId,
        })
        .returning({ id: events.id });
      await recordAudit(db, actor, {
        action: 'create',
        entityType: 'event',
        entityId: event!.id,
        label: request.body.name,
      });
      return reply.status(201).send({ id: event!.id });
    },
  );

  app.get(
    '/:id',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['events'],
        summary: 'Event details, contacts and role holders (FR-4.9)',
        params: idParams,
        response: { 200: z.object({ event: eventDetailSchema }), ...errors },
      },
    },
    async (request) => {
      const actor = requireActor(request);
      const event = await loadEvent(db, actor, request.params.id);
      return { event: await eventDetail(db, actor, event) };
    },
  );

  /** FR-11.6: tells assigned operators about changes that affect them. */
  async function tellAssigned(before: Event, after: EventChangeFields) {
    const changes = eventChanges(before, after);
    if (changes.length === 0) return;
    for (const person of await assignedPeople(db, before.id))
      await sendEmail({
        to: person.email,
        ...eventUpdateEmail({
          eventName: after.name,
          url: new URL(`/events/${before.id}`, config.APP_URL).toString(),
          changes,
        }),
      });
  }

  app.put(
    '/:id',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['events'],
        summary: 'Change event details (FR-4.2)',
        params: idParams,
        body: eventSchema,
        response: { 200: ok, ...errors },
      },
    },
    async (request) => {
      const actor = requireActor(request);
      const event = await loadManagedEvent(db, actor, request.params.id);
      await checkEventType(db, request.body.eventTypeId, event.eventTypeId);
      // FR-4.1, FR-1.7: cancelling is the Event Administrator's decision, not a Coordinator's.
      const cancelling = event.status === 'cancelled' || request.body.status === 'cancelled';
      if (
        cancelling &&
        event.status !== request.body.status &&
        !can.administerEvent(actor, event.id)
      )
        throw onlyOwnerCancels();
      const visibleGroupId = await checkVisibility(actor, request.body, event.visibleGroupId);
      await db
        .update(events)
        .set({ ...request.body, visibleGroupId })
        .where(eq(events.id, event.id));
      // FR-17.14: members who asked are told when their group's event opens for requests.
      if (request.body.status === 'open' && event.status !== 'open')
        await notifyGroupsOfOpening(deps, { ...event, ...request.body, visibleGroupId });
      await recordAudit(db, actor, {
        action: 'update',
        entityType: 'event',
        entityId: event.id,
        label: request.body.name,
        changes: diff(event, request.body, [
          'name',
          'eventTypeId',
          'startDate',
          'endDate',
          'timeZone',
          'venue',
          'location',
          'countryCode',
          'regionName',
          'county',
          'locality',
          'status',
          'visibility',
          'visibleGroupId',
          'publicListing',
          'trackingMethod',
        ]),
      });
      await tellAssigned(event, request.body);
      return { ok: true as const };
    },
  );

  app.put(
    '/:id/status',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['events'],
        summary:
          'Change only the event’s status, under the same rules as editing it (FR-4.24, FR-4.1, FR-4.2)',
        params: idParams,
        body: z.object({ status: z.enum(EVENT_STATUSES) }),
        response: { 200: ok, ...errors },
      },
    },
    async (request) => {
      const actor = requireActor(request);
      const event = await loadManagedEvent(db, actor, request.params.id);
      const { status } = request.body;
      if (status === event.status) return { ok: true as const };
      // FR-4.1, FR-1.7: cancelling, and undoing it, is the Event Administrator's decision.
      if (
        (event.status === 'cancelled' || status === 'cancelled') &&
        !can.administerEvent(actor, event.id)
      )
        throw onlyOwnerCancels();
      await db.update(events).set({ status }).where(eq(events.id, event.id));
      if (status === 'open') await notifyGroupsOfOpening(deps, event);
      await recordAudit(db, actor, {
        action: 'update',
        entityType: 'event',
        entityId: event.id,
        label: event.name,
        changes: diff(event, { status }, ['status']),
      });
      await tellAssigned(event, { ...event, status });
      return { ok: true as const };
    },
  );

  app.delete(
    '/:id',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['events'],
        summary: 'Delete an event (FR-4.1, FR-4.11)',
        params: idParams,
        querystring: z.object({ confirm: z.stringbool().default(false) }),
        response: { 200: ok, ...errors },
      },
    },
    async (request) => {
      const actor = requireActor(request);
      const event = await loadAdministeredEvent(db, actor, request.params.id, { write: false });
      // FR-4.11: deleting history needs confirmation; archiving keeps it.
      if ((await eventHistoryCount(db, event.id)) > 0 && !request.query.confirm)
        throw new AppError(
          409,
          'HAS_HISTORY',
          'This event has assignments or after-action reports. Archive it to keep its history, or confirm to delete it.',
        );
      const stored = await db
        .select({ key: files.storageKey })
        .from(files)
        .where(eq(files.eventId, event.id));
      await db.delete(events).where(eq(events.id, event.id));
      await recordAudit(db, actor, {
        action: 'delete',
        entityType: 'event',
        entityId: event.id,
        label: event.name,
      });
      for (const { key } of stored) await storage.delete(key);
      return { ok: true as const };
    },
  );

  app.post(
    '/:id/copy',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['events'],
        summary: 'Copy one of your events as the start of a new one, which you own (FR-4.10)',
        params: idParams,
        body: eventCopySchema,
        response: { 201: created, ...errors },
      },
    },
    async (request, reply) => {
      const actor = requireActor(request);
      const source = await loadAdministeredEvent(db, actor, request.params.id, { write: false });
      const days = daysBetween(source.startDate, request.body.startDate);
      const endDate = new Date(`${source.endDate}T00:00:00Z`);
      endDate.setUTCDate(endDate.getUTCDate() + days);

      const copiedFiles: string[] = [];
      try {
        const id = await db.transaction(async (tx) => {
          const [event] = await tx
            .insert(events)
            .values({
              name: request.body.name,
              ownerId: actor.userId,
              // FR-4.10: the copy keeps the kind, place and visibility, starts as a
              // Draft, and remembers its original, for "earlier years".
              copiedFromId: source.id,
              status: 'draft',
              eventTypeId: source.eventTypeId,
              location: source.location,
              latitude: source.latitude,
              longitude: source.longitude,
              countryCode: source.countryCode,
              regionName: source.regionName,
              regionCode: source.regionCode,
              county: source.county,
              locality: source.locality,
              geocoded: source.geocoded,
              visibility: source.visibility,
              publicListing: source.publicListing,
              startDate: request.body.startDate,
              endDate: endDate.toISOString().slice(0, 10),
              timeZone: source.timeZone,
              venue: source.venue,
              trackingMethod: source.trackingMethod,
              documentation: source.documentation,
              guidelines: source.guidelines,
            })
            .returning({ id: events.id });
          const eventId = event!.id;

          const contacts = await tx
            .select()
            .from(eventContacts)
            .where(eq(eventContacts.eventId, source.id));
          if (contacts.length > 0)
            await tx.insert(eventContacts).values(
              contacts.map(({ name, phone, email, notes }) => ({
                eventId,
                name,
                phone,
                email,
                notes,
              })),
            );

          const frequencies = await tx
            .select()
            .from(eventFrequencies)
            .where(eq(eventFrequencies.eventId, source.id));
          if (frequencies.length > 0)
            await tx.insert(eventFrequencies).values(
              frequencies.map(({ id: _, createdAt: _c, updatedAt: _u, ...f }) => ({
                ...f,
                eventId,
              })),
            );

          const sourceStations = await tx
            .select()
            .from(stations)
            .where(eq(stations.eventId, source.id));
          const gear = sourceStations.length
            ? await tx
                .select()
                .from(stationGear)
                .where(
                  inArray(
                    stationGear.stationId,
                    sourceStations.map((s) => s.id),
                  ),
                )
            : [];
          for (const station of sourceStations) {
            const [copy] = await tx
              .insert(stations)
              .values({
                eventId,
                number: station.number,
                name: station.name,
                location: station.location,
                latitude: station.latitude,
                longitude: station.longitude,
                opensAt: shiftDays(station.opensAt, days, source.timeZone),
                closesAt: shiftDays(station.closesAt, days, source.timeZone),
                slots: station.slots,
                notes: station.notes,
                isNetControl: station.isNetControl,
                isMobile: station.isMobile,
              })
              .returning({ id: stations.id });
            const items = gear.filter((g) => g.stationId === station.id);
            if (items.length > 0)
              await tx.insert(stationGear).values(
                items.map(({ categoryId, quantity, notes, sortOrder }) => ({
                  stationId: copy!.id,
                  categoryId,
                  quantity,
                  notes,
                  sortOrder,
                })),
              );
          }

          // Attachments get their own copy, so deleting one event's file leaves the other's.
          // Documentation files only; after-action report attachments stay with their event.
          const sourceFiles = await tx
            .select()
            .from(files)
            .where(and(eq(files.eventId, source.id), isNull(files.reportId)));
          for (const file of sourceFiles) {
            const extension = file.storageKey.split('.').at(1);
            const stored = await storage.put(await storage.get(file.storageKey), { extension });
            copiedFiles.push(stored.key);
            await tx.insert(files).values({
              eventId,
              uploadedBy: actor.userId,
              originalName: file.originalName,
              contentType: file.contentType,
              sizeBytes: stored.sizeBytes,
              storageKey: stored.key,
            });
          }
          await recordAudit(tx, actor, {
            action: 'create',
            entityType: 'event',
            entityId: eventId,
            label: request.body.name,
            changes: { copiedFrom: source.name },
          });
          return eventId;
        });
        return await reply.status(201).send({ id });
      } catch (err) {
        for (const key of copiedFiles) await storage.delete(key);
        throw err;
      }
    },
  );

  // Documentation and guidelines (FR-4.7, FR-4.8).
  app.get(
    '/:id/documents',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['events'],
        summary: 'Event documentation and guidelines (FR-4.7–4.9)',
        params: idParams,
        response: {
          200: z.object({ documentation: z.string(), guidelines: z.string() }),
          ...errors,
        },
      },
    },
    async (request) => {
      const event = await loadEvent(db, requireActor(request), request.params.id);
      return { documentation: event.documentation, guidelines: event.guidelines };
    },
  );

  app.put(
    '/:id/documents/:kind',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['events'],
        summary: 'Change the documentation or guidelines (FR-4.7, FR-4.8, TR-5.15)',
        params: z.object({ id: z.uuid(), kind: z.enum(EVENT_DOCUMENT_KINDS) }),
        body: eventDocumentSchema,
        response: { 200: z.object({ html: z.string() }), ...errors },
      },
    },
    async (request) => {
      const event = await loadManagedEvent(db, requireActor(request), request.params.id);
      const html = sanitizeRichText(request.body.html);
      await db
        .update(events)
        .set({ [request.params.kind]: html })
        .where(eq(events.id, event.id));
      return { html };
    },
  );

  // Event organizer contacts (FR-4.5).
  async function checkContactUser(userId: string | null) {
    if (userId) await requireActiveUser(db, userId, 'organizer');
  }

  app.post(
    '/:id/contacts',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['events'],
        summary: 'Add an event organizer contact (FR-4.5)',
        params: idParams,
        body: eventContactSchema,
        response: { 201: created, ...errors },
      },
    },
    async (request, reply) => {
      const event = await loadManagedEvent(db, requireActor(request), request.params.id);
      await checkContactUser(request.body.userId);
      const [contact] = await db
        .insert(eventContacts)
        .values({ ...request.body, eventId: event.id })
        .returning({ id: eventContacts.id });
      return reply.status(201).send({ id: contact!.id });
    },
  );

  app.put(
    '/:id/contacts/:contactId',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['events'],
        summary: 'Change an event organizer contact (FR-4.5)',
        params: contactParams,
        body: eventContactSchema,
        response: { 200: ok, ...errors },
      },
    },
    async (request) => {
      const event = await loadManagedEvent(db, requireActor(request), request.params.id);
      await checkContactUser(request.body.userId);
      const updated = await db
        .update(eventContacts)
        .set(request.body)
        .where(
          and(eq(eventContacts.id, request.params.contactId), eq(eventContacts.eventId, event.id)),
        )
        .returning({ id: eventContacts.id });
      if (updated.length === 0) throw notFound('Contact not found.');
      return { ok: true as const };
    },
  );

  app.delete(
    '/:id/contacts/:contactId',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['events'],
        summary: 'Remove an event organizer contact (FR-4.5)',
        params: contactParams,
        response: { 200: ok, ...errors },
      },
    },
    async (request) => {
      const event = await loadManagedEvent(db, requireActor(request), request.params.id);
      const removed = await db
        .delete(eventContacts)
        .where(
          and(eq(eventContacts.id, request.params.contactId), eq(eventContacts.eventId, event.id)),
        )
        .returning({ id: eventContacts.id });
      if (removed.length === 0) throw notFound('Contact not found.');
      return { ok: true as const };
    },
  );

  // Event Coordinators (FR-1.5, FR-1.12): appointed by the event's Event Administrator.
  async function appointCoordinator(
    actor: Actor,
    event: Event,
    user: { id: string; fullName: string; email: string },
  ) {
    const added = await db
      .insert(eventRoles)
      .values({ userId: user.id, eventId: event.id, role: 'coordinator' })
      .onConflictDoNothing()
      .returning({ userId: eventRoles.userId });
    if (added.length === 0) return;
    await recordAudit(db, actor, {
      action: 'update',
      entityType: 'event',
      entityId: event.id,
      label: event.name,
      changes: { coordinatorAdded: user.fullName },
    });
    // FR-1.12: tell them their contact details will be visible to the event's organizers.
    const { organizationName } = await getSettings(db);
    await sendEmail({
      to: user.email,
      ...coordinatorAppointedEmail({
        organizationName,
        eventName: event.name,
        eventUrl: new URL(`/events/${event.id}`, config.APP_URL).toString(),
      }),
    });
  }

  app.put(
    '/:id/coordinators/:userId',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['events'],
        summary: 'Make an operator an Event Coordinator for this event (FR-1.5, FR-1.12)',
        params: userParams,
        response: { 200: ok, ...errors },
      },
    },
    async (request) => {
      const actor = requireActor(request);
      const event = await loadAdministeredEvent(db, actor, request.params.id);
      const user = await requireActiveUser(db, request.params.userId, 'operator');
      await appointCoordinator(actor, event, user);
      return { ok: true as const };
    },
  );

  app.post(
    '/:id/coordinators',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['events'],
        summary:
          'Make an operator an Event Coordinator by their callsign, e.g. someone not yet involved in your events (FR-1.5)',
        params: idParams,
        body: z.object({ callsign: callsignSchema }),
        response: { 200: z.object({ fullName: z.string() }), ...errors },
      },
    },
    async (request) => {
      const actor = requireActor(request);
      const event = await loadAdministeredEvent(db, actor, request.params.id);
      const [user] = await db
        .select()
        .from(users)
        .where(
          and(
            eq(users.callsign, request.body.callsign),
            eq(users.kind, 'operator'),
            isNull(users.archivedAt),
            isNull(users.deactivatedAt),
          ),
        );
      if (!user) {
        const message = 'No active member has that callsign.';
        throw new AppError(404, 'NOT_FOUND', message, { callsign: message });
      }
      await appointCoordinator(actor, event, user);
      return { fullName: user.fullName };
    },
  );

  app.delete(
    '/:id/coordinators/:userId',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['events'],
        summary: 'Remove an Event Coordinator from this event (FR-1.5)',
        params: userParams,
        response: { 200: ok, ...errors },
      },
    },
    async (request) => {
      const actor = requireActor(request);
      const event = await loadAdministeredEvent(db, actor, request.params.id);
      const removed = await db
        .delete(eventRoles)
        .where(
          and(
            eq(eventRoles.eventId, event.id),
            eq(eventRoles.userId, request.params.userId),
            eq(eventRoles.role, 'coordinator'),
          ),
        )
        .returning({ userId: eventRoles.userId });
      if (removed.length > 0)
        await recordAudit(db, actor, {
          action: 'update',
          entityType: 'event',
          entityId: event.id,
          label: event.name,
          changes: { coordinatorRemoved: await nameOf(db, request.params.userId) },
        });
      return { ok: true as const };
    },
  );

  // Event Organizer accounts (FR-1.8, FR-3.11): linked by the event's managers.
  async function loadEventForOrganizers(
    request: Parameters<typeof requireActor>[0],
    id: string,
    write = true,
  ) {
    const actor = requireActor(request);
    const event = await loadEvent(db, actor, id, { write });
    if (!can.linkOrganizers(actor, event.id)) throw forbidden();
    return event;
  }

  /**
   * Event Organizer accounts a manager already works with: linked to an event
   * they manage, or invited by them. Others are invited, not picked (FR-3.11).
   */
  const knownOrganizers = (actor: Actor) => {
    const managed = [...managedEventIds(actor)];
    return or(
      managed.length
        ? inArray(
            users.id,
            db
              .select({ id: eventRoles.userId })
              .from(eventRoles)
              .where(and(eq(eventRoles.role, 'organizer'), inArray(eventRoles.eventId, managed))),
          )
        : undefined,
      inArray(
        users.id,
        db
          .select({ id: sql<string>`${invitations.acceptedUserId}` })
          .from(invitations)
          .where(eq(invitations.invitedBy, actor.userId)),
      ),
    );
  };

  app.get(
    '/:id/organizer-accounts',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['events'],
        summary: 'Event Organizer accounts that can be linked to this event (FR-3.11)',
        params: idParams,
        response: {
          200: z.object({
            accounts: z.array(
              z.object({ id: z.string(), fullName: z.string(), email: z.string() }),
            ),
          }),
          ...errors,
        },
      },
    },
    async (request) => {
      await loadEventForOrganizers(request, request.params.id, false);
      const known = knownOrganizers(requireActor(request));
      const accounts = await db
        .select({ id: users.id, fullName: users.fullName, email: users.email })
        .from(users)
        .where(
          and(
            eq(users.kind, 'organizer'),
            isNull(users.archivedAt),
            isNull(users.deactivatedAt),
            known,
          ),
        )
        .orderBy(asc(users.fullName));
      return { accounts };
    },
  );

  app.put(
    '/:id/organizers/:userId',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['events'],
        summary: 'Link an Event Organizer account to this event (FR-1.8, FR-3.11)',
        params: userParams,
        response: { 200: ok, ...errors },
      },
    },
    async (request) => {
      const event = await loadEventForOrganizers(request, request.params.id);
      const user = await requireActiveUser(db, request.params.userId, 'organizer');
      const [isKnown] = await db
        .select({ id: users.id })
        .from(users)
        .where(and(eq(users.id, user.id), knownOrganizers(requireActor(request))));
      if (!isKnown) throw notFound('Event Organizer account not found. Invite them instead.');
      const added = await db
        .insert(eventRoles)
        .values({ userId: user.id, eventId: event.id, role: 'organizer' })
        .onConflictDoNothing()
        .returning({ userId: eventRoles.userId });
      if (added.length > 0)
        await recordAudit(db, requireActor(request), {
          action: 'update',
          entityType: 'event',
          entityId: event.id,
          label: event.name,
          changes: { organizerLinked: user.fullName },
        });
      return { ok: true as const };
    },
  );

  app.delete(
    '/:id/organizers/:userId',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['events'],
        summary: 'Unlink an Event Organizer account from this event (FR-1.8, FR-3.11)',
        params: userParams,
        response: { 200: ok, ...errors },
      },
    },
    async (request) => {
      const event = await loadEventForOrganizers(request, request.params.id);
      const removed = await db
        .delete(eventRoles)
        .where(
          and(
            eq(eventRoles.eventId, event.id),
            eq(eventRoles.userId, request.params.userId),
            eq(eventRoles.role, 'organizer'),
          ),
        )
        .returning({ userId: eventRoles.userId });
      if (removed.length > 0)
        await recordAudit(db, requireActor(request), {
          action: 'update',
          entityType: 'event',
          entityId: event.id,
          label: event.name,
          changes: { organizerUnlinked: await nameOf(db, request.params.userId) },
        });
      return { ok: true as const };
    },
  );
};
