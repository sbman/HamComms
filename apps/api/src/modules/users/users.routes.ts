import { and, asc, eq, isNull, ne, sql } from 'drizzle-orm';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { requireActor } from '../../auth/auth.hooks.ts';
import { clearMfa, hasSecondFactor, securityKeyCounts } from '../../auth/mfa.service.ts';
import { deleteUserSessions } from '../../auth/sessions.ts';
import { users, type User } from '../../db/schema/index.ts';
import { recordAudit } from '../../lib/audit.ts';
import { orphanEvents } from '../event-admin/event-admin.routes.ts';
import type { RouteDeps } from '../../lib/deps.ts';
import { twoStepResetEmail } from '../../email/templates/auth-emails.ts';
import { AppError, conflict, errorResponseSchema, notFound } from '../../lib/errors.ts';

const userSummarySchema = z.object({
  id: z.string(),
  email: z.string(),
  fullName: z.string(),
  callsign: z.string().nullable(),
  kind: z.enum(['operator', 'organizer']),
  isAdmin: z.boolean(),
  isEventAdmin: z.boolean(),
  active: z.boolean(),
  lastLoginAt: z.string().nullable(),
  mfaEnabled: z.boolean(),
  eventAdminRevoked: z.boolean(),
});

/** `keys`: how many security keys the person has (FR-2.9). */
const toSummary = (user: User, keys = 0) => ({
  id: user.id,
  email: user.email,
  fullName: user.fullName,
  callsign: user.callsign,
  kind: user.kind,
  isAdmin: user.isAdmin,
  isEventAdmin: user.isEventAdmin,
  active: user.deactivatedAt === null,
  lastLoginAt: user.lastLoginAt?.toISOString() ?? null,
  mfaEnabled: user.totpEnabledAt !== null || keys > 0,
  eventAdminRevoked: user.eventAdminRevokedAt !== null,
});

/** Account management for Administrators (FR-1.3, FR-1.4, FR-2.4). */
export const userRoutes: FastifyPluginAsyncZod<RouteDeps> = async (app, { db, sendEmail }) => {
  app.get(
    '/',
    {
      config: { access: 'admin' },
      schema: {
        tags: ['users'],
        summary: 'List accounts',
        response: { 200: z.object({ users: z.array(userSummarySchema) }) },
      },
    },
    async () => {
      const rows = await db
        .select()
        .from(users)
        .where(isNull(users.archivedAt))
        .orderBy(asc(sql`lower(${users.fullName})`));
      const keys = await securityKeyCounts(db);
      return { users: rows.map((u) => toSummary(u, keys.get(u.id))) };
    },
  );

  app.patch(
    '/:id',
    {
      config: { access: 'admin' },
      schema: {
        tags: ['users'],
        summary: 'Deactivate or reactivate an account, or change the Administrator role',
        params: z.object({ id: z.uuid() }),
        body: z
          .object({ active: z.boolean().optional(), isAdmin: z.boolean().optional() })
          .refine((b) => b.active !== undefined || b.isAdmin !== undefined, {
            error: 'Nothing to change.',
          }),
        response: {
          200: z.object({ user: userSummarySchema }),
          404: errorResponseSchema,
          409: errorResponseSchema,
        },
      },
    },
    async (request) => {
      requireActor(request);
      const { id } = request.params;
      const { active, isAdmin } = request.body;
      const [user] = await db
        .select()
        .from(users)
        .where(and(eq(users.id, id), isNull(users.archivedAt)));
      if (!user) throw notFound('Account not found.');

      if (isAdmin && user.kind !== 'operator') {
        throw new AppError(400, 'NOT_AN_OPERATOR', 'Only operator accounts can be Administrators.');
      }

      // FR-1.4: never remove the last active Administrator.
      const losesAdmin =
        user.isAdmin && user.deactivatedAt === null && (isAdmin === false || active === false);
      if (losesAdmin) {
        const [{ count } = { count: 0 }] = await db
          .select({ count: sql<number>`count(*)::int` })
          .from(users)
          .where(
            and(
              eq(users.isAdmin, true),
              isNull(users.deactivatedAt),
              isNull(users.archivedAt),
              ne(users.id, user.id),
            ),
          );
        if (count === 0) {
          throw conflict('There must always be at least one active Administrator.');
        }
      }

      // FR-1.20: without the Administrator role, their events need the Event Administrator role.
      if (isAdmin === false && user.isAdmin && !user.isEventAdmin) await orphanEvents(db, user.id);
      const [updated] = await db
        .update(users)
        .set({
          ...(isAdmin !== undefined && { isAdmin }),
          ...(active !== undefined && {
            deactivatedAt: active ? null : (user.deactivatedAt ?? new Date()),
          }),
        })
        .where(eq(users.id, id))
        .returning();
      if (!updated) throw notFound('Account not found.');
      const keys = (await securityKeyCounts(db)).get(id);

      await recordAudit(db, requireActor(request), {
        action: 'update',
        entityType: 'user',
        entityId: user.id,
        label: user.fullName,
        changes: {
          ...(isAdmin !== undefined &&
            isAdmin !== user.isAdmin && { isAdmin: [user.isAdmin, isAdmin] }),
          ...(active !== undefined &&
            active !== (user.deactivatedAt === null) && {
              active: [user.deactivatedAt === null, active],
            }),
        },
      });
      // FR-2.4 / TR-5.2: a deactivated account loses all its sessions immediately.
      if (active === false) await deleteUserSessions(db, id);
      return { user: toSummary(updated, keys) };
    },
  );

  app.post(
    '/:id/mfa-reset',
    {
      config: { access: 'admin' },
      schema: {
        tags: ['users'],
        summary:
          'Turn off someone’s two-step sign-in (app, security keys, recovery codes), e.g. after a lost phone (FR-2.9)',
        params: z.object({ id: z.uuid() }),
        response: { 200: z.object({ user: userSummarySchema }), 404: errorResponseSchema },
      },
    },
    async (request) => {
      const actor = requireActor(request);
      const [user] = await db
        .select()
        .from(users)
        .where(and(eq(users.id, request.params.id), isNull(users.archivedAt)));
      if (!user) throw notFound('Account not found.');
      const wasOn = await hasSecondFactor(db, user);
      await db.transaction(async (tx) => {
        await clearMfa(tx, user.id);
        if (wasOn)
          await recordAudit(tx, actor, {
            action: 'update',
            entityType: 'user',
            entityId: user.id,
            label: user.fullName,
            changes: { twoStepSignIn: [true, false] },
          });
      });
      if (wasOn) {
        // Whoever has the sessions now signs in again; the member is told.
        await deleteUserSessions(db, user.id);
        await sendEmail({ to: user.email, ...twoStepResetEmail() });
      }
      return { user: toSummary({ ...user, totpEnabledAt: null }) };
    },
  );
};
