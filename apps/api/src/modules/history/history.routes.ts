import {
  ATTENDANCE,
  attendanceSchema,
  historyEntrySchema,
  type HistoryEntry,
} from '@raceorg/shared';
import { and, desc, eq, isNull, lte } from 'drizzle-orm';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { requireActor } from '../../auth/auth.hooks.ts';
import { can } from '../../auth/permissions.ts';
import type { Database } from '../../db/client.ts';
import { assignments, historyEntries, races, stations, users } from '../../db/schema/index.ts';
import { recordAudit } from '../../lib/audit.ts';
import type { RouteDeps } from '../../lib/deps.ts';
import { AppError, errorResponseSchema, forbidden, notFound } from '../../lib/errors.ts';
import { loadRace } from '../races/races.service.ts';

const errors = {
  400: errorResponseSchema,
  403: errorResponseSchema,
  404: errorResponseSchema,
  409: errorResponseSchema,
};
const entrySchema = z.object({
  id: z.string(),
  source: z.enum(['assignment', 'manual']),
  raceId: z.string().nullable(),
  raceName: z.string(),
  raceDate: z.string(),
  stationName: z.string().nullable(),
  startsAt: z.string().nullable(),
  endsAt: z.string().nullable(),
  timeZone: z.string().nullable(),
  attendance: z.enum(ATTENDANCE).nullable(),
  notes: z.string().nullable(),
});
const historyResponse = z.object({ entries: z.array(entrySchema) });
const ok = z.object({ ok: z.literal(true) });

/**
 * Someone's participation history (FR-14.1, FR-14.2): stations from completed
 * races (archived ones included), except no-shows, plus past races added by
 * Administrators. Newest first.
 */
export async function historyOf(db: Database, userId: string): Promise<HistoryEntry[]> {
  const worked = await db
    .select({
      id: assignments.id,
      raceId: races.id,
      raceName: races.name,
      raceDate: races.startDate,
      timeZone: races.timeZone,
      number: stations.number,
      stationName: stations.name,
      startsAt: assignments.startsAt,
      endsAt: assignments.endsAt,
      attendance: assignments.attendance,
    })
    .from(assignments)
    .innerJoin(races, eq(races.id, assignments.raceId))
    .innerJoin(stations, eq(stations.id, assignments.stationId))
    .where(and(eq(assignments.userId, userId), eq(races.status, 'completed')));
  const manual = await db
    .select()
    .from(historyEntries)
    .where(eq(historyEntries.userId, userId))
    .orderBy(desc(historyEntries.raceDate));
  const entries: HistoryEntry[] = [
    ...worked
      .filter((w) => w.attendance !== 'no_show')
      .map((w) => ({
        id: w.id,
        source: 'assignment' as const,
        raceId: w.raceId,
        raceName: w.raceName,
        raceDate: w.raceDate,
        stationName: `${String(w.number).padStart(2, '0')} ${w.stationName}`,
        startsAt: w.startsAt.toISOString(),
        endsAt: w.endsAt.toISOString(),
        timeZone: w.timeZone,
        attendance: w.attendance,
        notes: null,
      })),
    ...manual.map((m) => ({
      id: m.id,
      source: 'manual' as const,
      raceId: null,
      raceName: m.raceName,
      raceDate: m.raceDate,
      stationName: m.stationName,
      startsAt: null,
      endsAt: null,
      timeZone: null,
      attendance: null,
      notes: m.notes,
    })),
  ];
  return entries.sort(
    (a, b) => b.raceDate.localeCompare(a.raceDate) || a.raceName.localeCompare(b.raceName),
  );
}

/** Participation history (FR-14) and attendance (FR-14.4). */
export const historyRoutes: FastifyPluginAsyncZod<RouteDeps> = async (app, { db }) => {
  app.get(
    '/history/mine',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['history'],
        summary: 'Your races and stations worked (FR-14.2)',
        response: { 200: historyResponse },
      },
    },
    async (request) => ({ entries: await historyOf(db, requireActor(request).userId) }),
  );

  const userParams = z.object({ id: z.uuid() });

  app.get(
    '/operators/:id/history',
    {
      config: { access: 'admin' },
      schema: {
        tags: ['history'],
        summary: 'Any operator’s history (FR-14.3)',
        params: userParams,
        response: { 200: historyResponse, ...errors },
      },
    },
    async (request) => {
      if (!can.viewHistory(requireActor(request), request.params.id)) throw forbidden();
      return { entries: await historyOf(db, request.params.id) };
    },
  );

  app.post(
    '/operators/:id/history',
    {
      config: { access: 'admin' },
      schema: {
        tags: ['history'],
        summary: 'Add a past race worked before RaceOrg (FR-14.4)',
        params: userParams,
        body: historyEntrySchema,
        response: { 201: z.object({ id: z.string() }), ...errors },
      },
    },
    async (request, reply) => {
      const actor = requireActor(request);
      if (!can.addHistory(actor)) throw forbidden();
      const [user] = await db
        .select({ id: users.id, fullName: users.fullName })
        .from(users)
        .where(and(eq(users.id, request.params.id), eq(users.kind, 'operator')));
      if (!user) throw notFound('Operator not found.');
      const [row] = await db
        .insert(historyEntries)
        .values({ ...request.body, userId: user.id, createdBy: actor.userId })
        .returning({ id: historyEntries.id });
      await recordAudit(db, actor, {
        action: 'create',
        entityType: 'history',
        entityId: row!.id,
        label: `${user.fullName}: ${request.body.raceName}`,
        changes: { raceDate: request.body.raceDate },
      });
      return reply.status(201).send({ id: row!.id });
    },
  );

  app.delete(
    '/operators/:id/history/:entryId',
    {
      config: { access: 'admin' },
      schema: {
        tags: ['history'],
        summary: 'Remove a history entry an Administrator added (FR-14.4)',
        params: z.object({ id: z.uuid(), entryId: z.uuid() }),
        response: { 200: ok, ...errors },
      },
    },
    async (request) => {
      const actor = requireActor(request);
      if (!can.addHistory(actor)) throw forbidden();
      const removed = await db
        .delete(historyEntries)
        .where(
          and(
            eq(historyEntries.id, request.params.entryId),
            eq(historyEntries.userId, request.params.id),
          ),
        )
        .returning({ id: historyEntries.id, raceName: historyEntries.raceName });
      if (removed.length === 0) throw notFound('History entry not found.');
      await recordAudit(db, actor, {
        action: 'delete',
        entityType: 'history',
        entityId: removed[0]!.id,
        label: removed[0]!.raceName,
      });
      return { ok: true as const };
    },
  );

  async function loadMarkableRace(request: Parameters<typeof requireActor>[0], raceId: string) {
    const actor = requireActor(request);
    const race = await loadRace(db, actor, raceId, { write: true });
    if (!can.markAttendance(actor, race.id)) throw forbidden();
    return race;
  }

  app.put(
    '/races/:id/assignments/:assignmentId/attendance',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['history'],
        summary: 'Mark an assignment worked or no-show, after its shift starts (FR-14.4)',
        params: z.object({ id: z.uuid(), assignmentId: z.uuid() }),
        body: attendanceSchema,
        response: { 200: ok, ...errors },
      },
    },
    async (request) => {
      const race = await loadMarkableRace(request, request.params.id);
      const [assignment] = await db
        .select()
        .from(assignments)
        .where(
          and(eq(assignments.id, request.params.assignmentId), eq(assignments.raceId, race.id)),
        );
      if (!assignment) throw notFound('Assignment not found.');
      if (assignment.startsAt > new Date())
        throw new AppError(409, 'NOT_STARTED', 'Attendance can be marked once the shift starts.');
      await db
        .update(assignments)
        .set({ attendance: request.body.attendance })
        .where(eq(assignments.id, assignment.id));
      const [who] = await db
        .select({ fullName: users.fullName })
        .from(users)
        .where(eq(users.id, assignment.userId));
      await recordAudit(db, requireActor(request), {
        action: 'update',
        entityType: 'assignment',
        entityId: assignment.id,
        label: `${race.name}: ${who?.fullName ?? 'operator'}`,
        changes: { attendance: [assignment.attendance, request.body.attendance] },
      });
      return { ok: true as const };
    },
  );

  app.post(
    '/races/:id/attendance/all-worked',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['history'],
        summary: 'Mark every unmarked shift that has started as worked (FR-14.4)',
        params: z.object({ id: z.uuid() }),
        response: { 200: z.object({ marked: z.number() }), ...errors },
      },
    },
    async (request) => {
      const race = await loadMarkableRace(request, request.params.id);
      const marked = await db
        .update(assignments)
        .set({ attendance: 'worked' })
        .where(
          and(
            eq(assignments.raceId, race.id),
            isNull(assignments.attendance),
            lte(assignments.startsAt, new Date()),
          ),
        )
        .returning({ id: assignments.id });
      await recordAudit(
        db,
        requireActor(request),
        marked.map((m) => ({
          action: 'update' as const,
          entityType: 'assignment' as const,
          entityId: m.id,
          label: race.name,
          changes: { attendance: [null, 'worked'] },
        })),
      );
      return { marked: marked.length };
    },
  );
};
