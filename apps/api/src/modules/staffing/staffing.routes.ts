import {
  ATTENDANCE,
  assignSchema,
  AVAILABILITIES,
  GEAR_ICON_NAMES,
  updateAssignmentSchema,
  zonedToUtc,
  EVENT_STATUSES,
  eventMessageSchema,
  fullPeriods,
  REQUEST_STATUSES,
  requestDecisionSchema,
  type AssignmentWarning,
  type MyAssignment,
  type EventTeam,
} from '@hamcomms/shared';
import { and, eq, inArray, isNull, ne } from 'drizzle-orm';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { requireActor } from '../../auth/auth.hooks.ts';
import { can, type Actor } from '../../auth/permissions.ts';
import {
  assignments,
  eventRequests,
  events,
  helpers,
  stations,
  users,
  type Event,
  type StationRow,
} from '../../db/schema/index.ts';
import {
  assignedEmail,
  stationHours,
  movedEmail,
  eventMessageEmail,
  unassignedEmail,
} from '../../email/templates/staffing-emails.ts';
import { recordAudit } from '../../lib/audit.ts';
import type { RouteDeps } from '../../lib/deps.ts';
import { AppError, errorResponseSchema, forbidden, notFound } from '../../lib/errors.ts';
import { loadManagedEvent, loadEvent } from '../events/events.service.ts';
import { assignableHelpersWhere } from '../helpers/helpers.service.ts';
import { listStations, stationResponseSchema } from '../stations/stations.routes.ts';
import {
  assignableWhere,
  assignmentCandidates,
  assignmentWarnings,
  helperCandidates,
  helperWarnings,
  loadStaffing,
  lockStation,
  intersect,
  stationShifts,
  suggestedShift,
  syncRequestStatus,
  type Interval,
} from './staffing.service.ts';

const errors = {
  400: errorResponseSchema,
  403: errorResponseSchema,
  404: errorResponseSchema,
  409: errorResponseSchema,
};
const eventParams = z.object({ id: z.uuid() });
const ok = z.object({ ok: z.literal(true) });

const memberSchema = z.object({
  userId: z.string().nullable(),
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
      assignments: z.array(
        memberSchema.extend({
          id: z.string(),
          helper: z
            .object({
              id: z.string(),
              notes: z.string().nullable(),
              gear: z.array(z.string()).nullable(),
            })
            .nullable(),
          startsAt: z.string(),
          endsAt: z.string(),
          attendance: z.enum(ATTENDANCE).nullable(),
        }),
      ),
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

const helperCandidateSchema = z.object({
  helperId: z.string(),
  fullName: z.string(),
  callsign: z.string().nullable(),
  groupName: z.string().nullable(),
  warnings: z.array(warningSchema),
  gearMatches: z.array(z.string()),
  assignedHere: z.boolean(),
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
  suggested: z.object({ startsAt: z.string(), endsAt: z.string() }).nullable(),
  gearMatches: z.array(z.string()),
  assignedHere: z.boolean(),
});

/** A station and someone's hours there, for emails. */
const stationInfo = (s: StationRow, shift: Interval) => ({
  number: s.number,
  name: s.name,
  location: s.location,
  opensAt: shift.start,
  closesAt: shift.end,
});

const label = (s: StationRow) => `${String(s.number).padStart(2, '0')} ${s.name}`;
const hoursText = (shift: Interval, timeZone: string) =>
  stationHours(shift.start, shift.end, timeZone);

const warningsError = (messages: string[]) =>
  new AppError(409, 'ASSIGNMENT_WARNINGS', `Check before assigning: ${messages.join(' ')}`);

/**
 * FR-11.14: managers may confirm warnings for others, but can't put themselves
 * in two places at once.
 */
function refuseSelfClash(
  actor: { userId: string },
  userId: string | null,
  warnings: AssignmentWarning[],
) {
  if (userId !== actor.userId) return;
  const clashes = warnings.filter((w) => w.kind === 'overlap');
  if (clashes.length > 0)
    throw new AppError(
      409,
      'SELF_CLASH',
      `You’re already assigned elsewhere at that time. ${clashes.map((w) => w.message).join(' ')}`,
    );
}

/** Staffing an event: assignments, request review and messages (FR-11, FR-6.4, FR-6.5). */
export const staffingRoutes: FastifyPluginAsyncZod<RouteDeps> = async (
  app,
  { db, config, sendEmail },
) => {
  const eventUrl = (event: Event, path = '') =>
    new URL(`/events/${event.id}${path}`, config.APP_URL).toString();
  const mineUrl = new URL('/home', config.APP_URL).toString();

  async function loadStaffingEvent(actor: Actor, eventId: string) {
    const event = await loadEvent(db, actor, eventId);
    if (!can.viewStaffing(actor, event.id)) throw forbidden();
    return event;
  }

  /** An operator this manager may assign to this event (FR-11.2). */
  async function assignableOperator(actor: Actor, eventId: string, userId: string) {
    const [user] = await db
      .select({ id: users.id, email: users.email, fullName: users.fullName })
      .from(users)
      .where(and(eq(users.id, userId), assignableWhere(actor, eventId)));
    if (!user) {
      const message =
        'You can assign people who asked to work this event, or members of your groups. Invite anyone else to the event first.';
      throw new AppError(400, 'NOT_ASSIGNABLE', message, { userId: message });
    }
    return user;
  }

  /** FR-11.10: a helper of one of this manager's groups. */
  async function assignableHelper(actor: Actor, helperId: string) {
    const [helper] = await db
      .select({ id: helpers.id, fullName: helpers.fullName })
      .from(helpers)
      .where(and(eq(helpers.id, helperId), assignableHelpersWhere(actor)));
    if (!helper) {
      const message = 'You can assign helpers of the groups you manage or belong to.';
      throw new AppError(400, 'NOT_ASSIGNABLE', message, { helperId: message });
    }
    return helper;
  }

  app.get(
    '/events/:id/staffing',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['staffing'],
        summary: 'Stations, assignments, gear coverage and (for managers) requests (FR-11.1–11.3)',
        params: eventParams,
        response: { 200: staffingSchema, ...errors },
      },
    },
    async (request) => {
      const actor = requireActor(request);
      const event = await loadStaffingEvent(actor, request.params.id);
      return loadStaffing(db, actor, event);
    },
  );

  /** The station, if it belongs to the event. */
  async function findStation(eventId: string, stationId: string) {
    const [station] = await db
      .select()
      .from(stations)
      .where(and(eq(stations.id, stationId), eq(stations.eventId, eventId)));
    if (!station) throw notFound('Station not found.');
    return station;
  }

  /** The operator's request for the event, for their stated availability. */
  async function requestOf(eventId: string, userId: string) {
    const [row] = await db
      .select()
      .from(eventRequests)
      .where(and(eq(eventRequests.eventId, eventId), eq(eventRequests.userId, userId)));
    return row;
  }

  /**
   * The hours for an assignment: as given (event time), or by default the
   * station's window cut down to the operator's availability. They must lie
   * within the station's window.
   */
  function resolveShift(
    event: Event,
    station: StationRow,
    given: { startsAt: string | null; endsAt: string | null },
    fallback: Interval | null,
  ): Interval {
    const window = { start: station.opensAt, end: station.closesAt };
    if (given.startsAt && given.endsAt) {
      const shift = {
        start: zonedToUtc(given.startsAt, event.timeZone),
        end: zonedToUtc(given.endsAt, event.timeZone),
      };
      if (shift.start < window.start || shift.end > window.end)
        throw new AppError(400, 'VALIDATION_ERROR', 'Keep the hours within the station’s hours.', {
          endsAt: `Keep the hours within the station’s hours (${stationHours(window.start, window.end, event.timeZone)}).`,
        });
      return shift;
    }
    return (fallback && intersect(fallback, window)) ?? window;
  }

  /**
   * FR-11.15: assigning into hours when the station is already full overstaffs
   * it; a warning the manager confirms, like the others (FR-11.4).
   */
  function fullWarning(
    station: StationRow,
    existing: Interval[],
    shift: Interval,
    timeZone: string,
  ) {
    const ms = (i: Interval) => ({ start: i.start.getTime(), end: i.end.getTime() });
    const periods = fullPeriods(existing.map(ms), ms(shift), station.slots);
    if (periods.length === 0) return [];
    const when = periods
      .map((p) => stationHours(new Date(p.start), new Date(p.end), timeZone))
      .join(', ');
    const most = Math.max(...periods.map((p) => p.onDuty));
    return [
      `${station.name} is full ${when} (${most} of ${station.slots} on duty); this overstaffs it.`,
    ];
  }

  app.get(
    '/events/:id/stations/:stationId/candidates',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['staffing'],
        summary:
          'Operators who could work a station, for given hours, with warnings and gear matches (FR-11.4, FR-6.5)',
        params: z.object({ id: z.uuid(), stationId: z.uuid() }),
        querystring: z.object({
          from: z.iso.datetime().optional(),
          until: z.iso.datetime().optional(),
        }),
        response: {
          200: z.object({
            candidates: z.array(candidateSchema),
            helpers: z.array(helperCandidateSchema),
          }),
          ...errors,
        },
      },
    },
    async (request) => {
      const actor = requireActor(request);
      const event = await loadManagedEvent(db, actor, request.params.id);
      const station = await findStation(event.id, request.params.stationId);
      const window = { start: station.opensAt, end: station.closesAt };
      const { from, until } = request.query;
      const wanted =
        (from && until && intersect({ start: new Date(from), end: new Date(until) }, window)) ||
        window;
      return {
        candidates: await assignmentCandidates(db, actor, event, station, wanted),
        // FR-11.10: helpers who aren't on HamComms, from the manager's groups.
        helpers: await helperCandidates(db, actor, event, station, wanted),
      };
    },
  );

  app.post(
    '/events/:id/assignments',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['staffing'],
        summary: 'Assign an operator to a station, for all or part of its hours (FR-11.2, TR-4.6)',
        params: eventParams,
        body: assignSchema,
        response: { 201: z.object({ id: z.string() }), ...errors },
      },
    },
    async (request, reply) => {
      const actor = requireActor(request);
      const event = await loadManagedEvent(db, actor, request.params.id);
      const { stationId, userId, helperId, confirmWarnings } = request.body;
      // FR-11.10: a helper who isn't on HamComms, from one of the manager's groups.
      const person = userId
        ? { kind: 'member' as const, ...(await assignableOperator(actor, event.id, userId)) }
        : { kind: 'helper' as const, ...(await assignableHelper(actor, helperId!)) };
      const theirRequest = userId ? await requestOf(event.id, userId) : undefined;

      const { id, station, shift } = await db.transaction(async (tx) => {
        // TR-4.6: the lock makes two managers wait for each other, so a station can't overfill.
        const station = await lockStation(tx, event.id, stationId);
        if (!station) throw notFound('Station not found.');
        const window = { start: station.opensAt, end: station.closesAt };
        const shift = resolveShift(
          event,
          station,
          request.body,
          suggestedShift(window, theirRequest),
        );
        const [already] = await tx
          .select({ id: assignments.id })
          .from(assignments)
          .where(
            and(
              eq(assignments.stationId, stationId),
              userId ? eq(assignments.userId, userId) : eq(assignments.helperId, helperId!),
            ),
          );
        if (already)
          throw new AppError(409, 'ALREADY_ASSIGNED', 'They are already assigned to this station.');
        const full = fullWarning(
          station,
          await stationShifts(tx, stationId),
          shift,
          event.timeZone,
        );
        const key = (userId ?? helperId)!;
        const warnings =
          (
            await (userId ? assignmentWarnings : helperWarnings)(
              tx,
              actor,
              event,
              stationId,
              new Map([[key, shift]]),
            )
          ).get(key) ?? [];
        refuseSelfClash(actor, userId ?? null, warnings);
        const messages = [...warnings.map((w) => w.message), ...full];
        if (messages.length > 0 && !confirmWarnings) throw warningsError(messages);
        const [row] = await tx
          .insert(assignments)
          .values({
            eventId: event.id,
            stationId,
            userId: userId ?? null,
            helperId: helperId ?? null,
            startsAt: shift.start,
            endsAt: shift.end,
            assignedBy: actor.userId,
          })
          .returning({ id: assignments.id });
        if (userId) await syncRequestStatus(tx, event.id, userId);
        await recordAudit(tx, actor, {
          action: 'create',
          entityType: 'assignment',
          eventId: event.id,
          entityId: row!.id,
          label: `${event.name}: ${person.fullName}${person.kind === 'helper' ? ' (not on HamComms)' : ''} at ${label(station)}`,
          changes: { hours: hoursText(shift, event.timeZone) },
        });
        return { id: row!.id, station, shift };
      });

      // Helpers aren't on HamComms, so they get no email (FR-11.11).
      if (person.kind === 'member')
        await sendEmail({
          to: person.email,
          ...assignedEmail({
            eventName: event.name,
            timeZone: event.timeZone,
            url: mineUrl,
            station: stationInfo(station, shift),
          }),
        });
      return reply.status(201).send({ id });
    },
  );

  const assignmentParams = z.object({ id: z.uuid(), assignmentId: z.uuid() });

  /** An assignment with the member's email, or for a helper (FR-11.10) no email. */
  async function loadAssignment(eventId: string, assignmentId: string) {
    const [row] = await db
      .select({
        assignment: assignments,
        email: users.email,
        memberName: users.fullName,
        helperName: helpers.fullName,
      })
      .from(assignments)
      .leftJoin(users, eq(users.id, assignments.userId))
      .leftJoin(helpers, eq(helpers.id, assignments.helperId))
      .where(and(eq(assignments.id, assignmentId), eq(assignments.eventId, eventId)));
    if (!row) throw notFound('Assignment not found.');
    return {
      assignment: row.assignment,
      email: row.email,
      fullName: row.memberName ?? row.helperName ?? 'Someone',
    };
  }

  app.put(
    '/events/:id/assignments/:assignmentId',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['staffing'],
        summary: 'Move an assignment to another station, or change its hours (FR-11.2, TR-4.6)',
        params: assignmentParams,
        body: updateAssignmentSchema,
        response: { 200: ok, ...errors },
      },
    },
    async (request) => {
      const actor = requireActor(request);
      const event = await loadManagedEvent(db, actor, request.params.id);
      const { assignment, email, fullName } = await loadAssignment(
        event.id,
        request.params.assignmentId,
      );
      const { stationId, confirmWarnings } = request.body;
      const moving = stationId !== assignment.stationId;
      const current = { start: assignment.startsAt, end: assignment.endsAt };
      const theirRequest = assignment.userId
        ? await requestOf(event.id, assignment.userId)
        : undefined;
      const key = (assignment.userId ?? assignment.helperId)!;

      const result = await db.transaction(async (tx) => {
        const to = await lockStation(tx, event.id, stationId);
        if (!to) throw notFound('Station not found.');
        const from = moving ? (await lockStation(tx, event.id, assignment.stationId))! : to;
        const window = { start: to.opensAt, end: to.closesAt };
        // Moving keeps their hours where the new station is open, else works them out again.
        const shift = resolveShift(
          event,
          to,
          request.body,
          intersect(current, window) ?? suggestedShift(window, theirRequest),
        );
        if (moving) {
          const [already] = await tx
            .select({ id: assignments.id })
            .from(assignments)
            .where(
              and(
                eq(assignments.stationId, stationId),
                assignment.userId
                  ? eq(assignments.userId, assignment.userId)
                  : eq(assignments.helperId, assignment.helperId!),
              ),
            );
          if (already)
            throw new AppError(
              409,
              'ALREADY_ASSIGNED',
              'They are already assigned to that station.',
            );
        }
        const full = fullWarning(
          to,
          await stationShifts(tx, stationId, assignment.id),
          shift,
          event.timeZone,
        );
        const warnings =
          (
            await (assignment.userId ? assignmentWarnings : helperWarnings)(
              tx,
              actor,
              event,
              stationId,
              new Map([[key, shift]]),
              assignment.id,
            )
          ).get(key) ?? [];
        refuseSelfClash(actor, assignment.userId, warnings);
        const messages = [...warnings.map((w) => w.message), ...full];
        if (messages.length > 0 && !confirmWarnings) throw warningsError(messages);
        await tx
          .update(assignments)
          .set({ stationId, startsAt: shift.start, endsAt: shift.end, assignedBy: actor.userId })
          .where(eq(assignments.id, assignment.id));
        await recordAudit(tx, actor, {
          action: 'update',
          entityType: 'assignment',
          eventId: event.id,
          entityId: assignment.id,
          label: `${event.name}: ${fullName} at ${label(to)}`,
          changes: {
            ...(moving && { station: [label(from), label(to)] }),
            hours: [hoursText(current, event.timeZone), hoursText(shift, event.timeZone)],
          },
        });
        return { from, to, shift };
      });

      const unchanged =
        !moving &&
        result.shift.start.getTime() === current.start.getTime() &&
        result.shift.end.getTime() === current.end.getTime();
      if (!unchanged && email)
        await sendEmail({
          to: email,
          ...movedEmail({
            eventName: event.name,
            timeZone: event.timeZone,
            url: mineUrl,
            from: stationInfo(result.from, current),
            to: stationInfo(result.to, result.shift),
          }),
        });
      return { ok: true as const };
    },
  );

  app.delete(
    '/events/:id/assignments/:assignmentId',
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
      const event = await loadManagedEvent(db, actor, request.params.id);
      const { assignment, email, fullName } = await loadAssignment(
        event.id,
        request.params.assignmentId,
      );
      const station = await db.transaction(async (tx) => {
        const station = (await lockStation(tx, event.id, assignment.stationId))!;
        await tx.delete(assignments).where(eq(assignments.id, assignment.id));
        if (assignment.userId) await syncRequestStatus(tx, event.id, assignment.userId);
        await recordAudit(tx, actor, {
          action: 'delete',
          entityType: 'assignment',
          eventId: event.id,
          entityId: assignment.id,
          label: `${event.name}: ${fullName} at ${label(station)}`,
        });
        return station;
      });
      if (email)
        await sendEmail({
          to: email,
          ...unassignedEmail({
            eventName: event.name,
            timeZone: event.timeZone,
            url: eventUrl(event),
            station: stationInfo(station, { start: assignment.startsAt, end: assignment.endsAt }),
          }),
        });
      return { ok: true as const };
    },
  );

  app.put(
    '/events/:id/requests/:requestId/decision',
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
      const event = await loadManagedEvent(db, requireActor(request), request.params.id);
      const [row] = await db
        .select()
        .from(eventRequests)
        .where(
          and(eq(eventRequests.id, request.params.requestId), eq(eventRequests.eventId, event.id)),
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
        .update(eventRequests)
        .set({ status: request.body.status })
        .where(eq(eventRequests.id, row.id));
      return { ok: true as const };
    },
  );

  app.post(
    '/events/:id/messages',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['staffing'],
        summary: 'Email everyone assigned to, or who requested, the event (FR-11.7)',
        params: eventParams,
        body: eventMessageSchema,
        response: { 200: z.object({ sent: z.number() }), ...errors },
      },
    },
    async (request) => {
      const actor = requireActor(request);
      const event = await loadManagedEvent(db, actor, request.params.id);
      const { audience, subject, body } = request.body;
      const recipients =
        audience === 'assigned'
          ? await db
              .selectDistinct({ email: users.email })
              .from(assignments)
              .innerJoin(users, eq(users.id, assignments.userId))
              .where(and(eq(assignments.eventId, event.id), isNull(users.deactivatedAt)))
          : await db
              .selectDistinct({ email: users.email })
              .from(eventRequests)
              .innerJoin(users, eq(users.id, eventRequests.userId))
              .where(
                and(
                  eq(eventRequests.eventId, event.id),
                  ne(eventRequests.status, 'withdrawn'),
                  isNull(users.deactivatedAt),
                ),
              );
      const from = actor.callsign ? `${actor.fullName} (${actor.callsign})` : actor.fullName;
      for (const { email } of recipients)
        await sendEmail({
          to: email,
          replyTo: actor.email,
          ...eventMessageEmail({
            eventName: event.name,
            from,
            subject,
            body,
            url: eventUrl(event),
          }),
        });
      return { sent: recipients.length };
    },
  );

  app.get(
    '/events/:id/team',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['staffing'],
        summary: 'Who is working which station (FR-10.3)',
        params: eventParams,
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
                members: z.array(
                  memberSchema.extend({
                    helper: z
                      .object({
                        id: z.string(),
                        notes: z.string().nullable(),
                        gear: z.array(z.string()).nullable(),
                      })
                      .nullable(),
                    startsAt: z.string(),
                    endsAt: z.string(),
                    assignmentId: z.string(),
                    attendance: z.enum(ATTENDANCE).nullable(),
                  }),
                ),
              }),
            ),
          }),
          ...errors,
        },
      },
    },
    async (request): Promise<EventTeam> => {
      const actor = requireActor(request);
      const event = await loadEvent(db, actor, request.params.id);
      if (!can.viewTeam(actor, event.id)) throw forbidden();
      const staffing = await loadStaffing(db, actor, event);
      return {
        stations: staffing.stations.map((s) => ({
          id: s.id,
          number: s.number,
          name: s.name,
          opensAt: s.opensAt,
          closesAt: s.closesAt,
          slots: s.slots,
          members: s.assignments.map(({ id, ...m }) => ({ ...m, assignmentId: id })),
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
                event: z.object({
                  id: z.string(),
                  name: z.string(),
                  startDate: z.string(),
                  endDate: z.string(),
                  timeZone: z.string(),
                  status: z.enum(EVENT_STATUSES),
                }),
                station: stationResponseSchema,
                startsAt: z.string(),
                endsAt: z.string(),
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
        .select({
          id: assignments.id,
          stationId: assignments.stationId,
          startsAt: assignments.startsAt,
          endsAt: assignments.endsAt,
          event: events,
        })
        .from(assignments)
        .innerJoin(events, eq(events.id, assignments.eventId))
        .where(and(eq(assignments.userId, actor.userId), isNull(events.archivedAt)));
      if (mine.length === 0) return { assignments: [] };
      const eventIds = [...new Set(mine.map((m) => m.event.id))];
      const stationsByEvent = new Map(
        await Promise.all(eventIds.map(async (id) => [id, await listStations(db, id)] as const)),
      );
      const counts = await db
        .select({ stationId: assignments.stationId })
        .from(assignments)
        .where(inArray(assignments.eventId, eventIds));
      const result: MyAssignment[] = mine.map((m) => ({
        id: m.id,
        event: {
          id: m.event.id,
          name: m.event.name,
          startDate: m.event.startDate,
          endDate: m.event.endDate,
          timeZone: m.event.timeZone,
          status: m.event.status,
        },
        station: stationsByEvent.get(m.event.id)!.find((s) => s.id === m.stationId)!,
        startsAt: m.startsAt.toISOString(),
        endsAt: m.endsAt.toISOString(),
        filled: counts.filter((c) => c.stationId === m.stationId).length,
      }));
      return {
        assignments: result.sort((a, b) => a.startsAt.localeCompare(b.startsAt)),
      };
    },
  );
};
