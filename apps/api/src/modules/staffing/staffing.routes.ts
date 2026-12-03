import {
  assignSchema,
  AVAILABILITIES,
  GEAR_ICON_NAMES,
  moveAssignmentSchema,
  RACE_STATUSES,
  raceMessageSchema,
  REQUEST_STATUSES,
  requestDecisionSchema,
  type MyAssignment,
  type RaceTeam,
} from '@raceorg/shared';
import { and, eq, inArray, isNull, ne } from 'drizzle-orm';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { requireActor } from '../../auth/auth.hooks.ts';
import { can, type Actor } from '../../auth/permissions.ts';
import {
  assignments,
  raceRequests,
  races,
  stations,
  users,
  type Race,
  type StationRow,
} from '../../db/schema/index.ts';
import {
  assignedEmail,
  movedEmail,
  raceMessageEmail,
  unassignedEmail,
} from '../../email/templates/staffing-emails.ts';
import type { RouteDeps } from '../../lib/deps.ts';
import { AppError, errorResponseSchema, forbidden, notFound } from '../../lib/errors.ts';
import { loadManagedRace, loadRace } from '../races/races.service.ts';
import { listStations, stationResponseSchema } from '../stations/stations.routes.ts';
import {
  assignmentCandidates,
  assignmentWarnings,
  loadStaffing,
  lockStation,
  stationFilled,
  syncRequestStatus,
} from './staffing.service.ts';

const errors = {
  400: errorResponseSchema,
  403: errorResponseSchema,
  404: errorResponseSchema,
  409: errorResponseSchema,
};
const raceParams = z.object({ id: z.uuid() });
const ok = z.object({ ok: z.literal(true) });

const memberSchema = z.object({
  userId: z.string(),
  fullName: z.string(),
  callsign: z.string().nullable(),
  phone: z.string().nullable(),
  email: z.string().nullable(),
});
const warningSchema = z.object({
  kind: z.enum(['overlap', 'outside_availability', 'not_available', 'withdrawn']),
  message: z.string(),
});
const iconSchema = z.enum(GEAR_ICON_NAMES).nullable();

const staffingSchema = z.object({
  canManage: z.boolean(),
  stations: z.array(
    stationResponseSchema.extend({
      assignments: z.array(memberSchema.extend({ id: z.string() })),
      gearCoverage: z.array(
        z.object({
          categoryId: z.string(),
          categoryName: z.string(),
          icon: iconSchema,
          required: z.number(),
          offered: z.number(),
        }),
      ),
    }),
  ),
  requests: z
    .array(
      memberSchema.extend({
        id: z.string(),
        availability: z.enum(AVAILABILITIES),
        status: z.enum(REQUEST_STATUSES),
        availableFrom: z.string().nullable(),
        availableUntil: z.string().nullable(),
        stations: z.array(z.object({ id: z.string(), number: z.number(), name: z.string() })),
        anyStation: z.boolean(),
        gear: z.array(
          z.object({
            id: z.string(),
            description: z.string(),
            categoryId: z.string(),
            icon: iconSchema,
            quantity: z.number(),
          }),
        ),
        notes: z.string().nullable(),
        updatedAt: z.string(),
        assignedStationIds: z.array(z.string()),
      }),
    )
    .nullable(),
});

const candidateSchema = memberSchema.extend({
  request: z
    .object({
      id: z.string(),
      status: z.enum(REQUEST_STATUSES),
      availability: z.enum(AVAILABILITIES),
      rank: z.number().nullable(),
      anyStation: z.boolean(),
    })
    .nullable(),
  warnings: z.array(warningSchema),
  gearMatches: z.array(z.string()),
  assignedHere: z.boolean(),
});

const stationInfo = (s: StationRow) => ({
  number: s.number,
  name: s.name,
  location: s.location,
  opensAt: s.opensAt,
  closesAt: s.closesAt,
});

const warningsError = (messages: string[]) =>
  new AppError(409, 'ASSIGNMENT_WARNINGS', `Check before assigning: ${messages.join(' ')}`);

/** Staffing a race: assignments, request review and messages (FR-11, FR-6.4, FR-6.5). */
export const staffingRoutes: FastifyPluginAsyncZod<RouteDeps> = async (
  app,
  { db, config, sendEmail },
) => {
  const raceUrl = (race: Race, path = '') =>
    new URL(`/races/${race.id}${path}`, config.APP_URL).toString();
  const mineUrl = new URL('/mine', config.APP_URL).toString();

  async function loadStaffingRace(actor: Actor, raceId: string) {
    const race = await loadRace(db, actor, raceId);
    if (!can.viewStaffing(actor, race.id)) throw forbidden();
    return race;
  }

  async function activeOperator(userId: string) {
    const [user] = await db
      .select({ id: users.id, email: users.email })
      .from(users)
      .where(
        and(
          eq(users.id, userId),
          eq(users.kind, 'operator'),
          isNull(users.deactivatedAt),
          isNull(users.archivedAt),
        ),
      );
    if (!user)
      throw new AppError(400, 'VALIDATION_ERROR', 'Choose an active operator.', {
        userId: 'Choose an active operator.',
      });
    return user;
  }

  app.get(
    '/races/:id/staffing',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['staffing'],
        summary: 'Stations, assignments, gear coverage and (for managers) requests (FR-11.1–11.3)',
        params: raceParams,
        response: { 200: staffingSchema, ...errors },
      },
    },
    async (request) => {
      const actor = requireActor(request);
      const race = await loadStaffingRace(actor, request.params.id);
      return loadStaffing(db, actor, race);
    },
  );

  app.get(
    '/races/:id/stations/:stationId/candidates',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['staffing'],
        summary:
          'Operators who could work a station, with warnings and gear matches (FR-11.4, FR-6.5)',
        params: z.object({ id: z.uuid(), stationId: z.uuid() }),
        response: { 200: z.object({ candidates: z.array(candidateSchema) }), ...errors },
      },
    },
    async (request) => {
      const actor = requireActor(request);
      const race = await loadManagedRace(db, actor, request.params.id);
      const [station] = await db
        .select()
        .from(stations)
        .where(and(eq(stations.id, request.params.stationId), eq(stations.raceId, race.id)));
      if (!station) throw notFound('Station not found.');
      return { candidates: await assignmentCandidates(db, actor, race, station) };
    },
  );

  app.post(
    '/races/:id/assignments',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['staffing'],
        summary: 'Assign an operator to a station (FR-11.2, TR-4.6)',
        params: raceParams,
        body: assignSchema,
        response: { 201: z.object({ id: z.string() }), ...errors },
      },
    },
    async (request, reply) => {
      const actor = requireActor(request);
      const race = await loadManagedRace(db, actor, request.params.id);
      const { stationId, userId, confirmWarnings } = request.body;
      const operator = await activeOperator(userId);

      const { id, station } = await db.transaction(async (tx) => {
        // TR-4.6: the lock makes two managers wait for each other, so a station can't overfill.
        const station = await lockStation(tx, race.id, stationId);
        if (!station) throw notFound('Station not found.');
        const [already] = await tx
          .select({ id: assignments.id })
          .from(assignments)
          .where(and(eq(assignments.stationId, stationId), eq(assignments.userId, userId)));
        if (already)
          throw new AppError(409, 'ALREADY_ASSIGNED', 'They are already assigned to this station.');
        if ((await stationFilled(tx, stationId)) >= station.slots)
          throw new AppError(409, 'STATION_FULL', `${station.name} is already fully staffed.`);
        const warnings = (await assignmentWarnings(tx, race, station, [userId])).get(userId) ?? [];
        if (warnings.length > 0 && !confirmWarnings)
          throw warningsError(warnings.map((w) => w.message));
        const [row] = await tx
          .insert(assignments)
          .values({ raceId: race.id, stationId, userId, assignedBy: actor.userId })
          .returning({ id: assignments.id });
        await syncRequestStatus(tx, race.id, userId);
        return { id: row!.id, station };
      });

      await sendEmail({
        to: operator.email,
        ...assignedEmail({
          raceName: race.name,
          timeZone: race.timeZone,
          url: mineUrl,
          station: stationInfo(station),
        }),
      });
      return reply.status(201).send({ id });
    },
  );

  const assignmentParams = z.object({ id: z.uuid(), assignmentId: z.uuid() });

  async function loadAssignment(raceId: string, assignmentId: string) {
    const [row] = await db
      .select({ assignment: assignments, email: users.email })
      .from(assignments)
      .innerJoin(users, eq(users.id, assignments.userId))
      .where(and(eq(assignments.id, assignmentId), eq(assignments.raceId, raceId)));
    if (!row) throw notFound('Assignment not found.');
    return row;
  }

  app.put(
    '/races/:id/assignments/:assignmentId',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['staffing'],
        summary: 'Move an assignment to another station (FR-11.2, TR-4.6)',
        params: assignmentParams,
        body: moveAssignmentSchema,
        response: { 200: ok, ...errors },
      },
    },
    async (request) => {
      const actor = requireActor(request);
      const race = await loadManagedRace(db, actor, request.params.id);
      const { assignment, email } = await loadAssignment(race.id, request.params.assignmentId);
      const { stationId, confirmWarnings } = request.body;
      if (stationId === assignment.stationId) return { ok: true as const };

      const { from, to } = await db.transaction(async (tx) => {
        const to = await lockStation(tx, race.id, stationId);
        if (!to) throw notFound('Station not found.');
        const from = (await lockStation(tx, race.id, assignment.stationId))!;
        const [already] = await tx
          .select({ id: assignments.id })
          .from(assignments)
          .where(
            and(eq(assignments.stationId, stationId), eq(assignments.userId, assignment.userId)),
          );
        if (already)
          throw new AppError(409, 'ALREADY_ASSIGNED', 'They are already assigned to that station.');
        if ((await stationFilled(tx, stationId)) >= to.slots)
          throw new AppError(409, 'STATION_FULL', `${to.name} is already fully staffed.`);
        const warnings =
          (await assignmentWarnings(tx, race, to, [assignment.userId], assignment.id)).get(
            assignment.userId,
          ) ?? [];
        if (warnings.length > 0 && !confirmWarnings)
          throw warningsError(warnings.map((w) => w.message));
        await tx
          .update(assignments)
          .set({ stationId, assignedBy: actor.userId })
          .where(eq(assignments.id, assignment.id));
        return { from, to };
      });

      await sendEmail({
        to: email,
        ...movedEmail({
          raceName: race.name,
          timeZone: race.timeZone,
          url: mineUrl,
          from: stationInfo(from),
          to: stationInfo(to),
        }),
      });
      return { ok: true as const };
    },
  );

  app.delete(
    '/races/:id/assignments/:assignmentId',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['staffing'],
        summary: 'Remove an assignment (FR-11.2)',
        params: assignmentParams,
        response: { 200: ok, ...errors },
      },
    },
    async (request) => {
      const actor = requireActor(request);
      const race = await loadManagedRace(db, actor, request.params.id);
      const { assignment, email } = await loadAssignment(race.id, request.params.assignmentId);
      const station = await db.transaction(async (tx) => {
        const station = (await lockStation(tx, race.id, assignment.stationId))!;
        await tx.delete(assignments).where(eq(assignments.id, assignment.id));
        await syncRequestStatus(tx, race.id, assignment.userId);
        return station;
      });
      await sendEmail({
        to: email,
        ...unassignedEmail({
          raceName: race.name,
          timeZone: race.timeZone,
          url: raceUrl(race),
          station: stationInfo(station),
        }),
      });
      return { ok: true as const };
    },
  );

  app.put(
    '/races/:id/requests/:requestId/decision',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['staffing'],
        summary: 'Mark a request Not Assigned, or back to Pending (FR-10.8)',
        params: z.object({ id: z.uuid(), requestId: z.uuid() }),
        body: requestDecisionSchema,
        response: { 200: ok, ...errors },
      },
    },
    async (request) => {
      const race = await loadManagedRace(db, requireActor(request), request.params.id);
      const [row] = await db
        .select()
        .from(raceRequests)
        .where(
          and(eq(raceRequests.id, request.params.requestId), eq(raceRequests.raceId, race.id)),
        );
      if (!row) throw notFound('Request not found.');
      if (row.status === 'withdrawn')
        throw new AppError(409, 'REQUEST_WITHDRAWN', 'This request was withdrawn.');
      if (row.status === 'assigned')
        throw new AppError(
          409,
          'REQUEST_ASSIGNED',
          'They are assigned to a station. Remove the assignment first.',
        );
      await db
        .update(raceRequests)
        .set({ status: request.body.status })
        .where(eq(raceRequests.id, row.id));
      return { ok: true as const };
    },
  );

  app.post(
    '/races/:id/messages',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['staffing'],
        summary: 'Email everyone assigned to, or who requested, the race (FR-11.7)',
        params: raceParams,
        body: raceMessageSchema,
        response: { 200: z.object({ sent: z.number() }), ...errors },
      },
    },
    async (request) => {
      const actor = requireActor(request);
      const race = await loadManagedRace(db, actor, request.params.id);
      const { audience, subject, body } = request.body;
      const recipients =
        audience === 'assigned'
          ? await db
              .selectDistinct({ email: users.email })
              .from(assignments)
              .innerJoin(users, eq(users.id, assignments.userId))
              .where(and(eq(assignments.raceId, race.id), isNull(users.deactivatedAt)))
          : await db
              .selectDistinct({ email: users.email })
              .from(raceRequests)
              .innerJoin(users, eq(users.id, raceRequests.userId))
              .where(
                and(
                  eq(raceRequests.raceId, race.id),
                  ne(raceRequests.status, 'withdrawn'),
                  isNull(users.deactivatedAt),
                ),
              );
      const from = actor.callsign ? `${actor.fullName} (${actor.callsign})` : actor.fullName;
      for (const { email } of recipients)
        await sendEmail({
          to: email,
          replyTo: actor.email,
          ...raceMessageEmail({ raceName: race.name, from, subject, body, url: raceUrl(race) }),
        });
      return { sent: recipients.length };
    },
  );

  app.get(
    '/races/:id/team',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['staffing'],
        summary: 'Who is working which station (FR-10.3)',
        params: raceParams,
        response: {
          200: z.object({
            stations: z.array(
              z.object({
                id: z.string(),
                number: z.number(),
                name: z.string(),
                opensAt: z.string(),
                closesAt: z.string(),
                slots: z.number(),
                members: z.array(memberSchema),
              }),
            ),
          }),
          ...errors,
        },
      },
    },
    async (request): Promise<RaceTeam> => {
      const actor = requireActor(request);
      const race = await loadRace(db, actor, request.params.id);
      if (!can.viewTeam(actor, race.id)) throw forbidden();
      const staffing = await loadStaffing(db, actor, race);
      return {
        stations: staffing.stations.map((s) => ({
          id: s.id,
          number: s.number,
          name: s.name,
          opensAt: s.opensAt,
          closesAt: s.closesAt,
          slots: s.slots,
          members: s.assignments.map(({ id: _, ...m }) => m),
        })),
      };
    },
  );

  app.get(
    '/assignments/mine',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['staffing'],
        summary: 'Your assignments, soonest first (FR-11.5)',
        response: {
          200: z.object({
            assignments: z.array(
              z.object({
                id: z.string(),
                race: z.object({
                  id: z.string(),
                  name: z.string(),
                  startDate: z.string(),
                  endDate: z.string(),
                  timeZone: z.string(),
                  status: z.enum(RACE_STATUSES),
                }),
                station: stationResponseSchema,
                filled: z.number(),
              }),
            ),
          }),
        },
      },
    },
    async (request) => {
      const actor = requireActor(request);
      const mine = await db
        .select({ id: assignments.id, stationId: assignments.stationId, race: races })
        .from(assignments)
        .innerJoin(races, eq(races.id, assignments.raceId))
        .where(and(eq(assignments.userId, actor.userId), isNull(races.archivedAt)));
      if (mine.length === 0) return { assignments: [] };
      const raceIds = [...new Set(mine.map((m) => m.race.id))];
      const stationsByRace = new Map(
        await Promise.all(raceIds.map(async (id) => [id, await listStations(db, id)] as const)),
      );
      const counts = await db
        .select({ stationId: assignments.stationId })
        .from(assignments)
        .where(inArray(assignments.raceId, raceIds));
      const result: MyAssignment[] = mine.map((m) => ({
        id: m.id,
        race: {
          id: m.race.id,
          name: m.race.name,
          startDate: m.race.startDate,
          endDate: m.race.endDate,
          timeZone: m.race.timeZone,
          status: m.race.status,
        },
        station: stationsByRace.get(m.race.id)!.find((s) => s.id === m.stationId)!,
        filled: counts.filter((c) => c.stationId === m.stationId).length,
      }));
      return {
        assignments: result.sort((a, b) => a.station.opensAt.localeCompare(b.station.opensAt)),
      };
    },
  );
};
