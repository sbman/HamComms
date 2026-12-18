import {
  AGREEMENT_KINDS,
  agreementPublishSchema,
  eventAdminAcceptSchema,
  reasonSchema,
  type AgreementVersion,
  type EventAdminStatus,
} from '@hamcomms/shared';
import { and, count, desc, eq } from 'drizzle-orm';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { requireActor } from '../../auth/auth.hooks.ts';
import { sessionResponseSchema } from '../../auth/auth.schemas.ts';
import { sessionUserFor } from '../../auth/auth.service.ts';
import { hasSecondFactor } from '../../auth/mfa.service.ts';
import { acceptedVersion, currentAgreement } from '../../auth/standing.ts';
import type { DbOrTx } from '../../db/client.ts';
import {
  agreementAcceptances,
  agreements,
  events,
  eventTransfers,
  groupMembers,
  users,
  type Agreement,
  type User,
} from '../../db/schema/index.ts';
import { eventAdminRevokedEmail } from '../../email/templates/role-emails.ts';
import { recordAudit } from '../../lib/audit.ts';
import type { RouteDeps } from '../../lib/deps.ts';
import { AppError, conflict, errorResponseSchema, notFound } from '../../lib/errors.ts';
import { sanitizeRichText } from '../../lib/sanitize.ts';
import { getSettings } from '../settings/settings.repository.ts';

const errors = {
  400: errorResponseSchema,
  403: errorResponseSchema,
  404: errorResponseSchema,
  409: errorResponseSchema,
};

const agreementTextSchema = z.object({
  version: z.number(),
  body: z.string(),
  publishedAt: z.string(),
});

const statusSchema = z.object({
  held: z.boolean(),
  active: z.boolean(),
  twoStepOn: z.boolean(),
  agreement: agreementTextSchema,
  acceptedVersion: z.number().nullable(),
  ownedEventCount: z.number(),
});

const versionSchema = agreementTextSchema.extend({
  id: z.string(),
  publishedBy: z.string().nullable(),
  acceptedCount: z.number(),
});

const toText = (a: Agreement) => ({
  version: a.version,
  body: a.body,
  publishedAt: a.publishedAt.toISOString(),
});

const noAgreement = () =>
  new AppError(409, 'NO_AGREEMENT', 'There is no Event Administrator agreement to accept yet.');

/**
 * Ends someone's Event Administrator role (FR-1.17): their events lose their
 * owner and become read-only until an Administrator transfers them, and
 * offers made to them lapse. Returns how many events they owned.
 */
async function endEventAdmin(tx: DbOrTx, user: User): Promise<number> {
  await tx.update(users).set({ isEventAdmin: false }).where(eq(users.id, user.id));
  // FR-1.20: an Administrator still runs their events.
  if (user.isAdmin) return 0;
  return orphanEvents(tx, user.id);
}

/**
 * FR-1.17: someone who can no longer run events leaves theirs without an
 * owner (read-only until transferred), and offers made to them lapse.
 * Returns how many events they owned.
 */
export async function orphanEvents(tx: DbOrTx, userId: string): Promise<number> {
  const user = { id: userId };
  const orphaned = await tx
    .update(events)
    .set({ ownerId: null })
    .where(eq(events.ownerId, user.id))
    .returning({ id: events.id });
  await tx.delete(eventTransfers).where(eq(eventTransfers.toUserId, user.id));
  // FR-17.3: only those who run events manage groups; they stay members.
  await tx
    .update(groupMembers)
    .set({ role: 'member' })
    .where(and(eq(groupMembers.userId, user.id), eq(groupMembers.role, 'manager')));
  return orphaned.length;
}

/**
 * Becoming an Event Administrator (FR-1.14–FR-1.17), and the agreement they
 * accept, which Administrators publish new versions of (FR-1.19).
 */
export const eventAdminRoutes: FastifyPluginAsyncZod<RouteDeps> = async (
  app,
  { db, sendEmail },
) => {
  const me = async (userId: string) => {
    const [user] = await db.select().from(users).where(eq(users.id, userId));
    if (!user) throw notFound('Account not found.');
    return user;
  };

  app.get(
    '/event-admin',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['event-admin'],
        summary: 'Your standing as an Event Administrator, and the agreement (FR-1.14, FR-1.15)',
        response: { 200: statusSchema, ...errors },
      },
    },
    async (request): Promise<EventAdminStatus> => {
      const actor = requireActor(request);
      const user = await me(actor.userId);
      const agreement = await currentAgreement(db);
      if (!agreement) throw noAgreement();
      const [owned] = await db
        .select({ n: count() })
        .from(events)
        .where(eq(events.ownerId, user.id));
      return {
        held: user.isEventAdmin,
        active: actor.isEventAdmin,
        twoStepOn: await hasSecondFactor(db, user),
        agreement: toText(agreement),
        acceptedVersion: await acceptedVersion(db, user.id),
        ownedEventCount: owned?.n ?? 0,
      };
    },
  );

  app.post(
    '/event-admin',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['event-admin'],
        summary:
          'Become an Event Administrator, or accept a new version of the agreement (FR-1.14, FR-1.15)',
        body: eventAdminAcceptSchema,
        response: { 200: sessionResponseSchema, ...errors },
      },
    },
    async (request) => {
      const actor = requireActor(request);
      const user = await me(actor.userId);
      if (user.kind !== 'operator')
        throw new AppError(400, 'NOT_AN_OPERATOR', 'Only operator accounts can run events.');
      // FR-1.17: an Administrator's removal stands until an Administrator lifts it.
      if (user.eventAdminRevokedAt && !user.isEventAdmin)
        throw new AppError(
          403,
          'EVENT_ADMIN_REVOKED',
          'An Administrator removed your Event Administrator role. Ask an Administrator if you want to run events again.',
        );
      // FR-1.14, FR-2.9: two-step sign-in first.
      if (!(await hasSecondFactor(db, user)))
        throw new AppError(
          400,
          'MFA_REQUIRED',
          'Set up two-step sign-in first: Event Administrators must use it.',
        );
      const agreement = await currentAgreement(db);
      if (!agreement) throw noAgreement();
      if (request.body.agreementVersion !== agreement.version)
        throw conflict('The agreement has changed since you opened it. Read the new version.');

      await db.transaction(async (tx) => {
        const accepted = await tx
          .insert(agreementAcceptances)
          .values({ userId: user.id, agreementId: agreement.id })
          .onConflictDoNothing()
          .returning({ userId: agreementAcceptances.userId });
        if (accepted.length > 0)
          await recordAudit(tx, actor, {
            action: 'accept',
            entityType: 'agreement',
            entityId: agreement.id,
            label: `Event Administrator agreement, version ${agreement.version}`,
          });
        if (!user.isEventAdmin) {
          await tx.update(users).set({ isEventAdmin: true }).where(eq(users.id, user.id));
          await recordAudit(tx, actor, {
            action: 'update',
            entityType: 'user',
            entityId: user.id,
            label: user.fullName,
            changes: { isEventAdmin: [false, true] },
          });
        }
      });
      return { user: await sessionUserFor(db, await me(user.id)) };
    },
  );

  app.delete(
    '/event-admin',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['event-admin'],
        summary:
          'Give up the Event Administrator role; your events become read-only until transferred (FR-1.17)',
        response: { 200: sessionResponseSchema, ...errors },
      },
    },
    async (request) => {
      const actor = requireActor(request);
      const user = await me(actor.userId);
      if (user.isEventAdmin)
        await db.transaction(async (tx) => {
          const owned = await endEventAdmin(tx, user);
          await recordAudit(tx, actor, {
            action: 'update',
            entityType: 'user',
            entityId: user.id,
            label: user.fullName,
            changes: { isEventAdmin: [true, false], eventsLeftWithoutOwner: owned },
          });
        });
      return { user: await sessionUserFor(db, await me(user.id)) };
    },
  );

  app.post(
    '/users/:id/revoke-event-admin',
    {
      config: { access: 'admin' },
      schema: {
        tags: ['users'],
        summary:
          'Remove someone’s Event Administrator role, with a reason emailed to them (FR-1.17, FR-1.19)',
        params: z.object({ id: z.uuid() }),
        body: reasonSchema,
        response: { 200: z.object({ ok: z.literal(true) }), ...errors },
      },
    },
    async (request) => {
      const actor = requireActor(request);
      const user = await me(request.params.id);
      if (!user.isEventAdmin) throw conflict('They aren’t an Event Administrator.');
      const { reason } = request.body;
      const owned = await db.transaction(async (tx) => {
        const n = await endEventAdmin(tx, user);
        await tx
          .update(users)
          .set({ eventAdminRevokedAt: new Date() })
          .where(eq(users.id, user.id));
        await recordAudit(tx, actor, {
          action: 'update',
          entityType: 'user',
          entityId: user.id,
          label: user.fullName,
          changes: { isEventAdmin: [true, false], reason, eventsLeftWithoutOwner: n },
        });
        return n;
      });
      const { organizationName } = await getSettings(db);
      await sendEmail({
        to: user.email,
        ...eventAdminRevokedEmail({ organizationName, reason, ownedEvents: owned }),
      });
      return { ok: true as const };
    },
  );

  app.delete(
    '/users/:id/revoke-event-admin',
    {
      config: { access: 'admin' },
      schema: {
        tags: ['users'],
        summary: 'Let someone whose Event Administrator role was removed upgrade again (FR-1.17)',
        params: z.object({ id: z.uuid() }),
        response: { 200: z.object({ ok: z.literal(true) }), ...errors },
      },
    },
    async (request) => {
      const actor = requireActor(request);
      const user = await me(request.params.id);
      if (!user.eventAdminRevokedAt) return { ok: true as const };
      await db.transaction(async (tx) => {
        await tx.update(users).set({ eventAdminRevokedAt: null }).where(eq(users.id, user.id));
        await recordAudit(tx, actor, {
          action: 'update',
          entityType: 'user',
          entityId: user.id,
          label: user.fullName,
          changes: { eventAdminRevoked: [true, false] },
        });
      });
      return { ok: true as const };
    },
  );

  app.get(
    '/admin/agreements',
    {
      config: { access: 'admin' },
      schema: {
        tags: ['event-admin'],
        summary:
          'Every version of the Event Administrator agreement, or the terms of use, newest first (FR-1.19)',
        querystring: z.object({ kind: z.enum(AGREEMENT_KINDS).default('event_admin') }),
        response: { 200: z.object({ versions: z.array(versionSchema) }) },
      },
    },
    async (request): Promise<{ versions: AgreementVersion[] }> => {
      const rows = await db
        .select({ agreement: agreements, publishedBy: users.fullName })
        .from(agreements)
        .leftJoin(users, eq(users.id, agreements.publishedBy))
        .where(eq(agreements.kind, request.query.kind))
        .orderBy(desc(agreements.version));
      const counts = await db
        .select({ agreementId: agreementAcceptances.agreementId, n: count() })
        .from(agreementAcceptances)
        .groupBy(agreementAcceptances.agreementId);
      const accepted = new Map(counts.map((c) => [c.agreementId, c.n]));
      return {
        versions: rows.map(({ agreement, publishedBy }) => ({
          id: agreement.id,
          ...toText(agreement),
          publishedBy,
          acceptedCount: accepted.get(agreement.id) ?? 0,
        })),
      };
    },
  );

  app.post(
    '/admin/agreements',
    {
      config: { access: 'admin' },
      schema: {
        tags: ['event-admin'],
        summary:
          'Publish a new version of the Event Administrator agreement; everyone accepts it again before using the role (FR-1.15, FR-1.19)',
        body: agreementPublishSchema,
        response: { 201: z.object({ version: z.number() }), ...errors },
      },
    },
    async (request, reply) => {
      const actor = requireActor(request);
      const body = sanitizeRichText(request.body.body);
      if (body.replace(/<[^>]*>/g, '').trim() === '') {
        const message = 'Enter the agreement text.';
        throw new AppError(400, 'VALIDATION_ERROR', message, { body: message });
      }
      const { kind } = request.body;
      const title =
        kind === 'terms'
          ? 'Terms of use'
          : kind === 'privacy'
            ? 'Privacy policy'
            : 'Event Administrator agreement';
      const version = await db.transaction(async (tx) => {
        const current = await currentAgreement(tx, kind);
        const next = (current?.version ?? 0) + 1;
        const [row] = await tx
          .insert(agreements)
          .values({ kind, version: next, body, publishedBy: actor.userId })
          .returning();
        await recordAudit(tx, actor, {
          action: 'create',
          entityType: 'agreement',
          entityId: row!.id,
          label: `${title}, version ${next}`,
        });
        return next;
      });
      return reply.status(201).send({ version });
    },
  );
};
