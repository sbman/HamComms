import {
  ATTENDANCE,
  attendanceSchema,
  historyEntrySchema,
  type HistoryEntry,
} from '@hamcomms/shared';
import { and, desc, eq, inArray, isNull, lte } from 'drizzle-orm';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { requireActor } from '../../auth/auth.hooks.ts';
import { can } from '../../auth/permissions.ts';
import type { Database } from '../../db/client.ts';
import {
  assignments,
  eventRequests,
  historyEntries,
  events,
  helpers,
  stations,
  users,
} from '../../db/schema/index.ts';
import { recordAudit } from '../../lib/audit.ts';
import type { RouteDeps } from '../../lib/deps.ts';
import { AppError, errorResponseSchema, forbidden, notFound } from '../../lib/errors.ts';
import { loadEvent } from '../events/events.service.ts';

const errors = {
  400: errorResponseSchema,
  403: errorResponseSchema,
  404: errorResponseSchema,
  409: errorResponseSchema,
};
const entrySchema = z.object({
  id: z.string(),
  source: z.enum(['assignment', 'manual', 'self', 'removed']),
  eventId: z.string().nullable(),
  eventName: z.string(),
  eventDate: z.string(),
  stationName: z.string().nullable(),
  startsAt: z.string().nullable(),
  endsAt: z.string().nullable(),
  timeZone: z.string().nullable(),
  attendance: z.enum(ATTENDANCE).nullable(),
  notes: z.string().nullable(),
  eventTypeName: z.string().nullable(),
  region: z.string().nullable(),
});
const historyResponse = z.object({ entries: z.array(entrySchema) });
const ok = z.object({ ok: z.literal(true) });

/**
 * Someone's participation history (FR-14.1, FR-14.2): stations from completed
 * events (archived ones included), except no-shows, plus past events added by
 * Administrators. Newest first.
 */
export async function historyOf(db: Database, userId: string): Promise<HistoryEntry[]> {
  const worked = await db
    .select({
      id: assignments.id,
      eventId: events.id,
      eventName: events.name,
      eventDate: events.startDate,
      timeZone: events.timeZone,
      number: stations.number,
      stationName: stations.name,
      startsAt: assignments.startsAt,
      endsAt: assignments.endsAt,
      attendance: assignments.attendance,
    })
    .from(assignments)
    .innerJoin(events, eq(events.id, assignments.eventId))
    .innerJoin(stations, eq(stations.id, assignments.stationId))
    .where(and(eq(assignments.userId, userId), eq(events.status, 'completed')));
  const manual = await db
    .select()
    .from(historyEntries)
    .where(eq(historyEntries.userId, userId))
    .orderBy(desc(historyEntries.eventDate));
  const entries: HistoryEntry[] = [
    ...worked
      .filter((w) => w.attendance !== 'no_show')
      .map((w) => ({
        id: w.id,
        source: 'assignment' as const,
        eventId: w.eventId,
        eventName: w.eventName,
        eventDate: w.eventDate,
        stationName: `${String(w.number).padStart(2, '0')} ${w.stationName}`,
        startsAt: w.startsAt.toISOString(),
        endsAt: w.endsAt.toISOString(),
        timeZone: w.timeZone,
        attendance: w.attendance,
        notes: null,
        eventTypeName: null,
        region: null,
      })),
    ...manual.map((m) => ({
      id: m.id,
      source: m.selfReported
        ? ('self' as const)
        : m.eventTypeName !== null
          ? ('removed' as const)
          : ('manual' as const),
      eventId: null,
      eventName: m.eventName,
      eventDate: m.eventDate,
      stationName: m.stationName,
      startsAt: null,
      endsAt: null,
      timeZone: null,
      attendance: null,
      notes: m.notes,
      eventTypeName: m.eventTypeName,
      region: m.region,
    })),
  ];
  return entries.sort(
    (a, b) => b.eventDate.localeCompare(a.eventDate) || a.eventName.localeCompare(b.eventName),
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
        summary: 'Your events and stations worked (FR-14.2)',
        response: { 200: historyResponse },
      },
    },
    async (request) => ({ entries: await historyOf(db, requireActor(request).userId) }),
  );

  app.post(
    '/history/mine',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['history'],
        summary: 'Add an event you worked outside HamComms, shown as self-reported (FR-14.6)',
        body: historyEntrySchema,
        response: { 201: z.object({ id: z.string() }), ...errors },
      },
    },
    async (request, reply) => {
      const actor = requireActor(request);
      if (actor.kind !== 'operator') throw forbidden('Only operators have a history.');
      const [row] = await db
        .insert(historyEntries)
        .values({
          ...request.body,
          userId: actor.userId,
          createdBy: actor.userId,
          selfReported: true,
        })
        .returning({ id: historyEntries.id });
      await recordAudit(db, actor, {
        action: 'create',
        entityType: 'history',
        entityId: row!.id,
        label: `${actor.fullName}: ${request.body.eventName} (self-reported)`,
        changes: { eventDate: request.body.eventDate },
      });
      return reply.status(201).send({ id: row!.id });
    },
  );

  app.delete(
    '/history/mine/:entryId',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['history'],
        summary: 'Remove one of your self-reported entries (FR-14.6)',
        params: z.object({ entryId: z.uuid() }),
        response: { 200: ok, ...errors },
      },
    },
    async (request) => {
      const actor = requireActor(request);
      const removed = await db
        .delete(historyEntries)
        .where(
          and(
            eq(historyEntries.id, request.params.entryId),
            eq(historyEntries.userId, actor.userId),
            eq(historyEntries.selfReported, true),
          ),
        )
        .returning({ id: historyEntries.id, eventName: historyEntries.eventName });
      if (removed.length === 0) throw notFound('History entry not found.');
      await recordAudit(db, actor, {
        action: 'delete',
        entityType: 'history',
        entityId: removed[0]!.id,
        label: `${actor.fullName}: ${removed[0]!.eventName} (self-reported)`,
      });
      return { ok: true as const };
    },
  );

  const userParams = z.object({ id: z.uuid() });

  app.get(
    '/operators/:id/history',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['history'],
        summary:
          'An operator’s history: any, for Administrators; for event managers, operators who requested their events (FR-14.3)',
        params: userParams,
        response: { 200: historyResponse, ...errors },
      },
    },
    async (request) => {
      const actor = requireActor(request);
      if (!can.viewHistory(actor, request.params.id)) {
        // FR-14.3: event managers see the history of operators who asked to work their events.
        const managed = [...actor.ownedEventIds, ...actor.coordinatorEventIds];
        const [asked] = managed.length
          ? await db
              .select({ id: eventRequests.id })
              .from(eventRequests)
              .where(
                and(
                  eq(eventRequests.userId, request.params.id),
                  inArray(eventRequests.eventId, managed),
                ),
              )
              .limit(1)
          : [];
        if (!asked) throw forbidden();
      }
      return { entries: await historyOf(db, request.params.id) };
    },
  );

  app.post(
    '/operators/:id/history',
    {
      config: { access: 'admin' },
      schema: {
        tags: ['history'],
        summary: 'Add a past event worked before HamComms (FR-14.4)',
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
        label: `${user.fullName}: ${request.body.eventName}`,
        changes: { eventDate: request.body.eventDate },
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
        .returning({ id: historyEntries.id, eventName: historyEntries.eventName });
      if (removed.length === 0) throw notFound('History entry not found.');
      await recordAudit(db, actor, {
        action: 'delete',
        entityType: 'history',
        entityId: removed[0]!.id,
        label: removed[0]!.eventName,
      });
      return { ok: true as const };
    },
  );

  async function loadMarkableEvent(request: Parameters<typeof requireActor>[0], eventId: string) {
    const actor = requireActor(request);
    const event = await loadEvent(db, actor, eventId, { write: true });
    if (!can.markAttendance(actor, event.id)) throw forbidden();
    return event;
  }

  app.put(
    '/events/:id/assignments/:assignmentId/attendance',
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
      const event = await loadMarkableEvent(request, request.params.id);
      const [assignment] = await db
        .select()
        .from(assignments)
        .where(
          and(eq(assignments.id, request.params.assignmentId), eq(assignments.eventId, event.id)),
        );
      if (!assignment) throw notFound('Assignment not found.');
      if (assignment.startsAt > new Date())
        throw new AppError(409, 'NOT_STARTED', 'Attendance can be marked once the shift starts.');
      await db
        .update(assignments)
        .set({ attendance: request.body.attendance })
        .where(eq(assignments.id, assignment.id));
      const [who] = assignment.userId
        ? await db
            .select({ fullName: users.fullName })
            .from(users)
            .where(eq(users.id, assignment.userId))
        : await db
            .select({ fullName: helpers.fullName })
            .from(helpers)
            .where(eq(helpers.id, assignment.helperId!));
      await recordAudit(db, requireActor(request), {
        action: 'update',
        entityType: 'assignment',
        eventId: event.id,
        entityId: assignment.id,
        label: `${event.name}: ${who?.fullName ?? 'operator'}`,
        changes: { attendance: [assignment.attendance, request.body.attendance] },
      });
      return { ok: true as const };
    },
  );

  app.post(
    '/events/:id/attendance/all-worked',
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
      const event = await loadMarkableEvent(request, request.params.id);
      const marked = await db
        .update(assignments)
        .set({ attendance: 'worked' })
        .where(
          and(
            eq(assignments.eventId, event.id),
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
          eventId: event.id,
          label: event.name,
          changes: { attendance: [null, 'worked'] },
        })),
      );
      return { marked: marked.length };
    },
  );
};
