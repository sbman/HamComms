import { helperSchema, type HelperHistoryEntry, type HelperMatchView } from '@hamcomms/shared';
import { and, asc, desc, eq, isNull } from 'drizzle-orm';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { requireActor } from '../../auth/auth.hooks.ts';
import { can } from '../../auth/permissions.ts';
import {
  assignments,
  events,
  helperGear,
  helperMatches,
  helpers,
  stations,
  users,
} from '../../db/schema/index.ts';
import { diff, recordAudit } from '../../lib/audit.ts';
import type { RouteDeps } from '../../lib/deps.ts';
import { AppError, errorResponseSchema, forbidden, notFound } from '../../lib/errors.ts';
import { loadGroup } from '../groups/groups.service.ts';
import {
  checkHelperCallsign,
  gearOf,
  helperView,
  loadManagedHelper,
  mergeHelper,
  removeHelper,
} from './helpers.service.ts';

const errors = {
  400: errorResponseSchema,
  403: errorResponseSchema,
  404: errorResponseSchema,
  409: errorResponseSchema,
};
const gearView = z.object({
  categoryId: z.string(),
  categoryName: z.string(),
  description: z.string().nullable(),
  quantity: z.number(),
});
const helperResponse = z.object({
  id: z.string(),
  fullName: z.string(),
  callsign: z.string().nullable(),
  mobilePhone: z.string().nullable(),
  notes: z.string().nullable(),
  gear: z.array(gearView),
});
const groupParams = z.object({ id: z.uuid() });
const helperParams = z.object({ id: z.uuid(), helperId: z.uuid() });

/** Helpers who aren't on HamComms, kept by groups (FR-11.8, FR-11.9, FR-11.13, FR-14.7). */
export const helperRoutes: FastifyPluginAsyncZod<RouteDeps> = async (app, { db }) => {
  /** The group, for someone who may see its helpers. */
  async function viewableGroup(actor: ReturnType<typeof requireActor>, groupId: string) {
    const group = await loadGroup(db, actor, groupId);
    if (!can.viewHelpers(actor, group.id) && !can.manageHelpers(actor, group.id))
      throw forbidden('Only the group’s members see its helpers.');
    return group;
  }

  app.get(
    '/groups/:id/helpers',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['groups'],
        summary: 'The group’s helpers who aren’t on HamComms (FR-11.8, FR-11.9)',
        params: groupParams,
        response: { 200: z.object({ helpers: z.array(helperResponse) }), ...errors },
      },
    },
    async (request) => {
      const actor = requireActor(request);
      const group = await viewableGroup(actor, request.params.id);
      const rows = await db
        .select()
        .from(helpers)
        .where(and(eq(helpers.groupId, group.id), isNull(helpers.removedAt)))
        .orderBy(asc(helpers.fullName));
      const gear = await gearOf(
        db,
        rows.map((r) => r.id),
      );
      return { helpers: rows.map((r) => helperView(r, gear.get(r.id) ?? [])) };
    },
  );

  async function saveGear(
    tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
    helperId: string,
    gear: z.output<typeof helperSchema>['gear'],
  ) {
    await tx.delete(helperGear).where(eq(helperGear.helperId, helperId));
    if (gear.length > 0)
      await tx.insert(helperGear).values(
        gear.map((g) => ({
          helperId,
          categoryId: g.categoryId,
          description: g.description,
          quantity: g.quantity,
        })),
      );
  }

  app.post(
    '/groups/:id/helpers',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['groups'],
        summary: 'Add a helper who isn’t on HamComms (FR-11.8)',
        params: groupParams,
        body: helperSchema,
        response: { 201: z.object({ id: z.string() }), ...errors },
      },
    },
    async (request, reply) => {
      const actor = requireActor(request);
      const group = await loadGroup(db, actor, request.params.id);
      if (!can.manageHelpers(actor, group.id))
        throw new AppError(403, 'FORBIDDEN', 'Only the group’s Group Managers can do that.');
      const { gear, callsign, ...fields } = request.body;
      const sign = callsign || null;
      await checkHelperCallsign(db, sign);
      const id = await db.transaction(async (tx) => {
        const [row] = await tx
          .insert(helpers)
          .values({ ...fields, callsign: sign, groupId: group.id, createdBy: actor.userId })
          .returning({ id: helpers.id });
        await saveGear(tx, row!.id, gear);
        await recordAudit(tx, actor, {
          action: 'create',
          entityType: 'helper',
          entityId: row!.id,
          groupId: group.id,
          label: `${group.name}: ${fields.fullName}`,
        });
        return row!.id;
      });
      return reply.status(201).send({ id });
    },
  );

  app.put(
    '/groups/:id/helpers/:helperId',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['groups'],
        summary: 'Change a helper (FR-11.8)',
        params: helperParams,
        body: helperSchema,
        response: { 200: z.object({ ok: z.literal(true) }), ...errors },
      },
    },
    async (request) => {
      const actor = requireActor(request);
      const helper = await loadManagedHelper(db, actor, request.params.id, request.params.helperId);
      const { gear, callsign, ...fields } = request.body;
      const sign = callsign || null;
      await checkHelperCallsign(db, sign, helper.id);
      await db.transaction(async (tx) => {
        await tx
          .update(helpers)
          .set({ ...fields, callsign: sign })
          .where(eq(helpers.id, helper.id));
        await saveGear(tx, helper.id, gear);
        await recordAudit(tx, actor, {
          action: 'update',
          entityType: 'helper',
          entityId: helper.id,
          groupId: request.params.id,
          label: fields.fullName,
          changes: diff(helper, { ...fields, callsign: sign }, ['fullName', 'callsign']),
        });
      });
      return { ok: true as const };
    },
  );

  app.delete(
    '/groups/:id/helpers/:helperId',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['groups'],
        summary: 'Remove a helper: past assignments stay as history, contact details go (FR-11.13)',
        params: helperParams,
        response: { 200: z.object({ ok: z.literal(true) }), ...errors },
      },
    },
    async (request) => {
      const actor = requireActor(request);
      const helper = await loadManagedHelper(db, actor, request.params.id, request.params.helperId);
      await db.transaction(async (tx) => {
        await removeHelper(tx, helper.id);
        await recordAudit(tx, actor, {
          action: 'delete',
          entityType: 'helper',
          entityId: helper.id,
          groupId: request.params.id,
          label: helper.fullName,
        });
      });
      return { ok: true as const };
    },
  );

  app.get(
    '/groups/:id/helpers/:helperId/history',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['groups'],
        summary: 'Where a helper has worked (FR-11.12)',
        params: helperParams,
        response: {
          200: z.object({
            entries: z.array(
              z.object({
                assignmentId: z.string(),
                eventId: z.string(),
                eventName: z.string(),
                eventDate: z.string(),
                stationName: z.string(),
                attendance: z.enum(['worked', 'no_show']).nullable(),
              }),
            ),
          }),
          ...errors,
        },
      },
    },
    async (request) => {
      const actor = requireActor(request);
      await viewableGroup(actor, request.params.id);
      const [helper] = await db
        .select({ id: helpers.id })
        .from(helpers)
        .where(
          and(eq(helpers.id, request.params.helperId), eq(helpers.groupId, request.params.id)),
        );
      if (!helper) throw notFound('Helper not found.');
      const rows = await db
        .select({
          assignmentId: assignments.id,
          eventId: events.id,
          eventName: events.name,
          eventDate: events.startDate,
          number: stations.number,
          station: stations.name,
          attendance: assignments.attendance,
        })
        .from(assignments)
        .innerJoin(events, eq(events.id, assignments.eventId))
        .innerJoin(stations, eq(stations.id, assignments.stationId))
        .where(eq(assignments.helperId, helper.id))
        .orderBy(desc(events.startDate));
      const entries: HelperHistoryEntry[] = rows.map((r) => ({
        assignmentId: r.assignmentId,
        eventId: r.eventId,
        eventName: r.eventName,
        eventDate: r.eventDate,
        stationName: `${String(r.number).padStart(2, '0')} ${r.station}`,
        attendance: r.attendance,
      }));
      return { entries };
    },
  );

  app.get(
    '/groups/:id/helper-matches',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['groups'],
        summary: 'New members who may be the group’s helpers, to confirm (FR-14.7)',
        params: groupParams,
        response: {
          200: z.object({
            matches: z.array(
              z.object({
                id: z.string(),
                helper: z.object({
                  id: z.string(),
                  fullName: z.string(),
                  callsign: z.string().nullable(),
                }),
                member: z.object({
                  id: z.string(),
                  fullName: z.string(),
                  callsign: z.string().nullable(),
                }),
                createdAt: z.string(),
              }),
            ),
          }),
          ...errors,
        },
      },
    },
    async (request) => {
      const actor = requireActor(request);
      const group = await loadGroup(db, actor, request.params.id);
      if (!can.manageHelpers(actor, group.id)) return { matches: [] };
      const rows = await db
        .select({ match: helperMatches, helper: helpers, member: users })
        .from(helperMatches)
        .innerJoin(helpers, eq(helpers.id, helperMatches.helperId))
        .innerJoin(users, eq(users.id, helperMatches.userId))
        .where(
          and(
            eq(helpers.groupId, group.id),
            isNull(helpers.removedAt),
            isNull(helperMatches.decidedAt),
          ),
        )
        .orderBy(asc(helperMatches.createdAt));
      const matches: HelperMatchView[] = rows
        // The member's callsign must still be the helper's.
        .filter((r) => r.member.callsign === r.helper.callsign)
        .map((r) => ({
          id: r.match.id,
          helper: { id: r.helper.id, fullName: r.helper.fullName, callsign: r.helper.callsign },
          member: { id: r.member.id, fullName: r.member.fullName, callsign: r.member.callsign },
          createdAt: r.match.createdAt.toISOString(),
        }));
      return { matches };
    },
  );

  app.post(
    '/groups/:id/helper-matches/:matchId',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['groups'],
        summary: 'Confirm or decline that a new member is one of the group’s helpers (FR-14.7)',
        params: z.object({ id: z.uuid(), matchId: z.uuid() }),
        body: z.object({ confirm: z.boolean() }),
        response: { 200: z.object({ moved: z.number() }), ...errors },
      },
    },
    async (request) => {
      const actor = requireActor(request);
      const group = await loadGroup(db, actor, request.params.id);
      if (!can.manageHelpers(actor, group.id))
        throw new AppError(403, 'FORBIDDEN', 'Only the group’s Group Managers can do that.');
      const moved = await db.transaction(async (tx) => {
        const [row] = await tx
          .update(helperMatches)
          .set({
            decision: request.body.confirm ? 'confirmed' : 'declined',
            decidedBy: actor.userId,
            decidedAt: new Date(),
          })
          .where(and(eq(helperMatches.id, request.params.matchId), isNull(helperMatches.decidedAt)))
          .returning();
        if (!row) throw notFound('That match was already decided.');
        const [helper] = await tx
          .select()
          .from(helpers)
          .where(
            and(
              eq(helpers.id, row.helperId),
              eq(helpers.groupId, group.id),
              isNull(helpers.removedAt),
            ),
          );
        if (!helper) throw notFound('Helper not found.');
        const [member] = await tx
          .select({ callsign: users.callsign, fullName: users.fullName })
          .from(users)
          .where(eq(users.id, row.userId));
        if (request.body.confirm && member?.callsign !== helper.callsign)
          throw new AppError(409, 'MATCH_CHANGED', 'The member’s callsign has changed since.');
        const count = request.body.confirm ? await mergeHelper(tx, helper, row.userId) : 0;
        await recordAudit(tx, actor, {
          action: 'update',
          entityType: 'helper',
          entityId: helper.id,
          groupId: group.id,
          label: `${helper.fullName}${request.body.confirm ? ` is ${member?.fullName ?? 'a member'}` : ' is not the new member'}`,
          changes: { match: [null, request.body.confirm ? 'confirmed' : 'declined'], moved: count },
        });
        return count;
      });
      return { moved };
    },
  );
};
