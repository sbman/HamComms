import { adminProfileUpdateSchema, GEAR_ICON_NAMES, type OperatorSummary } from '@hamcomms/shared';
import { and, asc, eq, exists, ilike, inArray, isNull, or, sql, type SQL } from 'drizzle-orm';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { requireActor } from '../../auth/auth.hooks.ts';
import { can, managedEventIds, type Actor } from '../../auth/permissions.ts';
import {
  assignments,
  callsignChanges,
  eventRequests,
  gearCategories,
  gearItems,
  users,
} from '../../db/schema/index.ts';
import { diff, recordAudit } from '../../lib/audit.ts';
import type { RouteDeps } from '../../lib/deps.ts';
import { errorResponseSchema, forbidden, notFound } from '../../lib/errors.ts';
import { gearItemResponseSchema, knownIcon, listGear } from '../gear/gear.service.ts';
import {
  callsignHistory,
  previousCallsigns,
  recordCallsignChange,
} from '../profile/callsign-changes.ts';
import { profileSchema, toProfile, updateProfile } from '../profile/profile.service.ts';

const callsignHistorySchema = z.object({
  oldCallsign: z.string(),
  newCallsign: z.string(),
  changedAt: z.string(),
  changedBy: z.string(),
  licence: z.object({
    result: z
      .enum(['match', 'name_mismatch', 'not_found', 'inactive', 'unavailable', 'not_checked'])
      .nullable(),
    source: z.enum(['callook', 'fcc']).nullable(),
    name: z.string().nullable(),
    checkedAt: z.string().nullable(),
  }),
});

const operatorSummarySchema = z.object({
  id: z.string(),
  callsign: z.string().nullable(),
  fullName: z.string(),
  email: z.string(),
  mobilePhone: z.string().nullable(),
  tshirtSize: z.string().nullable(),
  active: z.boolean(),
  gear: z.array(
    z.object({
      categoryId: z.string(),
      categoryName: z.string(),
      icon: z.enum(GEAR_ICON_NAMES).nullable(),
      quantity: z.number(),
    }),
  ),
});

const idParams = z.object({ id: z.uuid() });

/**
 * Operators who requested or are assigned to the events an event manager
 * manages (FR-7.7). Administrators see everyone (FR-7.6).
 */
function involvedIn(db: RouteDeps['db'], actor: Actor): SQL | undefined {
  if (can.manageProfiles(actor)) return undefined;
  const managed = [...managedEventIds(actor)];
  if (managed.length === 0) return sql`false`;
  return or(
    exists(
      db
        .select({ one: sql`1` })
        .from(eventRequests)
        .where(and(eq(eventRequests.userId, users.id), inArray(eventRequests.eventId, managed))),
    ),
    exists(
      db
        .select({ one: sql`1` })
        .from(assignments)
        .where(and(eq(assignments.userId, users.id), inArray(assignments.eventId, managed))),
    ),
  );
}

/**
 * The operator directory: profiles and gear, searchable and filterable by gear
 * category (FR-7.6, FR-8.5). Administrators see every operator and edit
 * profiles; event managers see, read-only, the operators involved in their
 * events (FR-7.7). Searching all operators comes with Phase 19.
 */
export const operatorRoutes: FastifyPluginAsyncZod<RouteDeps> = async (app, deps) => {
  const { db } = deps;
  const requireDirectory = (actor: Actor) => {
    if (!can.viewOperators(actor)) throw forbidden();
  };

  app.get(
    '/',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['operators'],
        summary: 'Operators with their gear, optionally filtered (FR-8.5)',
        querystring: z.object({
          categoryId: z.uuid().optional(),
          q: z.string().trim().max(100).optional(),
        }),
        response: {
          200: z.object({ operators: z.array(operatorSummarySchema) }),
          403: errorResponseSchema,
        },
      },
    },
    async (request) => {
      const actor = requireActor(request);
      requireDirectory(actor);
      const { categoryId, q } = request.query;
      const pattern = q ? `%${q.replace(/[%_\\]/g, '\\$&')}%` : undefined;
      const rows = await db
        .select()
        .from(users)
        .where(
          and(
            eq(users.kind, 'operator'),
            isNull(users.archivedAt),
            involvedIn(db, actor),
            pattern
              ? or(
                  ilike(users.fullName, pattern),
                  ilike(users.callsign, pattern),
                  ilike(users.email, pattern),
                  // FR-7.15: found by an earlier callsign too.
                  exists(
                    db
                      .select({ one: sql`1` })
                      .from(callsignChanges)
                      .where(
                        and(
                          eq(callsignChanges.userId, users.id),
                          ilike(callsignChanges.oldCallsign, pattern),
                        ),
                      ),
                  ),
                )
              : undefined,
            categoryId
              ? exists(
                  db
                    .select({ one: sql`1` })
                    .from(gearItems)
                    .where(
                      and(eq(gearItems.userId, users.id), eq(gearItems.categoryId, categoryId)),
                    ),
                )
              : undefined,
          ),
        )
        .orderBy(asc(users.callsign));

      const ids = rows.map((u) => u.id);
      const gear = ids.length
        ? await db
            .select({
              userId: gearItems.userId,
              categoryId: gearCategories.id,
              categoryName: gearCategories.name,
              icon: gearCategories.icon,
              sortOrder: gearCategories.sortOrder,
              quantity: sql<number>`sum(${gearItems.quantity})::int`,
            })
            .from(gearItems)
            .innerJoin(gearCategories, eq(gearCategories.id, gearItems.categoryId))
            .where(inArray(gearItems.userId, ids))
            .groupBy(gearItems.userId, gearCategories.id)
            .orderBy(asc(gearCategories.sortOrder))
        : [];

      const operators: OperatorSummary[] = rows.map((u) => ({
        id: u.id,
        callsign: u.callsign,
        fullName: u.fullName,
        email: u.email,
        mobilePhone: u.mobilePhone,
        tshirtSize: u.tshirtSize,
        active: u.deactivatedAt === null,
        gear: gear
          .filter((g) => g.userId === u.id)
          .map((g) => ({
            categoryId: g.categoryId,
            categoryName: g.categoryName,
            icon: knownIcon(g.icon),
            quantity: g.quantity,
          })),
      }));
      return { operators };
    },
  );

  app.get(
    '/:id',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['operators'],
        summary: "Someone's full profile and gear (FR-7.6, FR-8.5)",
        params: idParams,
        response: {
          200: z.object({
            profile: profileSchema,
            gear: z.array(gearItemResponseSchema),
            /** FR-7.16: callsign changes with their licence checks; Administrators only. */
            callsignHistory: z.array(callsignHistorySchema).optional(),
          }),
          403: errorResponseSchema,
          404: errorResponseSchema,
        },
      },
    },
    async (request) => {
      const actor = requireActor(request);
      requireDirectory(actor);
      const [user] = await db
        .select()
        .from(users)
        .where(and(eq(users.id, request.params.id), involvedIn(db, actor)));
      if (!user) throw notFound('Person not found.');
      const profile = toProfile(user, await previousCallsigns(db, user));
      // An event manager needs to reach them, not to know where they live.
      if (!can.manageProfiles(actor)) profile.mailingAddress = null;
      return {
        profile,
        gear: await listGear(db, user.id),
        ...(actor.isAdmin ? { callsignHistory: await callsignHistory(db, user.id) } : {}),
      };
    },
  );

  app.patch(
    '/:id',
    {
      config: { access: 'admin' },
      schema: {
        tags: ['operators'],
        summary: "Edit someone's profile, including their sign-in email (FR-7.6)",
        params: idParams,
        body: adminProfileUpdateSchema,
        response: {
          200: z.object({ profile: profileSchema }),
          400: errorResponseSchema,
          404: errorResponseSchema,
          409: errorResponseSchema,
        },
      },
    },
    async (request) => {
      const [user] = await db.select().from(users).where(eq(users.id, request.params.id));
      if (!user) throw notFound('Person not found.');
      const updated = await updateProfile(db, user, request.body);
      // FR-7.14: the callsign has its own audit entry, notice and licence check.
      await recordCallsignChange(deps, user, updated, requireActor(request));
      await recordAudit(db, requireActor(request), {
        action: 'update',
        entityType: 'user',
        entityId: user.id,
        label: updated.fullName,
        // Profile fields only; never password hashes or tokens.
        changes: diff(user, updated, [
          'email',
          'fullName',
          'mobilePhone',
          'secondaryPhone',
          'mailingAddress',
          'tshirtSize',
          'licenseClass',
          'emergencyContactName',
          'emergencyContactPhone',
          'contactSharing',
          'groupContactSharing',
        ]),
      });
      return { profile: toProfile(updated, await previousCallsigns(db, updated)) };
    },
  );
};
