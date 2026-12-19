import { fitsCapacity } from '@hamcomms/shared';
import type {
  AssignmentCandidate,
  AssignmentWarning,
  GearCoverage,
  HelperCandidate,
  RequestReview,
  StaffAssignment,
  StaffMember,
  Staffing,
} from '@hamcomms/shared';
import { and, asc, eq, inArray, isNull, ne, or, sql, type SQL } from 'drizzle-orm';
import { can, managedEventIds, type Actor } from '../../auth/permissions.ts';
import type { Database } from '../../db/client.ts';
import {
  assignments,
  gearCategories,
  gearItems,
  eventRequests,
  groups,
  helperGear,
  helpers,
  eventRoles,
  groupMembers,
  events,
  requestGear,
  requestStations,
  stationGear,
  stations,
  users,
  type Event,
  type StationRow,
} from '../../db/schema/index.ts';
import { stationHours } from '../../email/templates/staffing-emails.ts';
import { eventAdministrators } from '../events/events.service.ts';
import { assignableHelpersWhere, seesHelperDetails } from '../helpers/helpers.service.ts';
import { knownIcon } from '../gear/gear.service.ts';
import { listStations } from '../stations/stations.routes.ts';

export type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0];
type Db = Database | Transaction;

interface Person {
  id: string;
  fullName: string;
  callsign: string | null;
  mobilePhone: string | null;
  email: string;
  contactSharing: boolean;
}

const personColumns = {
  id: users.id,
  fullName: users.fullName,
  callsign: users.callsign,
  mobilePhone: users.mobilePhone,
  email: users.email,
  contactSharing: users.contactSharing,
};

/** The event's managers, whose details Event Organizers always see (FR-1.11). */
async function managerIds(db: Db, eventId: string) {
  const rows = await db
    .select({ userId: eventRoles.userId })
    .from(eventRoles)
    .where(and(eq(eventRoles.eventId, eventId), eq(eventRoles.role, 'coordinator')));
  const [event] = await db
    .select({ ownerId: events.ownerId, ownerGroupId: events.ownerGroupId })
    .from(events)
    .where(eq(events.id, eventId));
  const administrators = event ? await eventAdministrators(db, event) : [];
  return new Set([...rows.map((r) => r.userId), ...administrators.map((a) => a.id)]);
}

/**
 * Someone on an event's staffing screens, with only the contact details the
 * viewer may see (TR-5.11). `working`: they requested or are assigned to the
 * event; other operators (assignment candidates) show no contact details.
 */
function member(
  viewer: Actor,
  eventId: string,
  person: Person,
  managers: Set<string>,
  assigned: boolean,
  working = true,
): StaffMember & { userId: string } {
  const access = can.seeContact(viewer, {
    id: person.id,
    contactSharing: person.contactSharing,
    workingEventIds: working ? [eventId] : [],
    assignedEventIds: assigned ? [eventId] : [],
    managedEventIds: managers.has(person.id) ? [eventId] : [],
  });
  const show = access !== 'none';
  return {
    userId: person.id,
    fullName: person.fullName,
    callsign: person.callsign,
    phone: show ? person.mobilePhone : null,
    email: show ? person.email : null,
  };
}

/**
 * FR-11.2: who an event manager may assign: operators who asked to work the
 * event (an invited member accepts by asking), those already assigned to it,
 * active members of the groups the manager manages or belongs to, and the
 * event's own managers (themselves included). Anyone else is invited to the
 * event first.
 */
export function assignableWhere(actor: Actor, eventId: string): SQL {
  const groupIds = [...(actor.groupIds ?? [])];
  return and(
    eq(users.kind, 'operator'),
    isNull(users.deactivatedAt),
    isNull(users.archivedAt),
    or(
      inArray(
        users.id,
        sql`(SELECT ${eventRequests.userId} FROM ${eventRequests} WHERE ${eventRequests.eventId} = ${eventId})`,
      ),
      inArray(
        users.id,
        sql`(SELECT ${assignments.userId} FROM ${assignments} WHERE ${assignments.eventId} = ${eventId})`,
      ),
      groupIds.length
        ? inArray(
            users.id,
            sql`(SELECT ${groupMembers.userId} FROM ${groupMembers} WHERE ${groupMembers.status} = 'active' AND ${inArray(groupMembers.groupId, groupIds)})`,
          )
        : undefined,
      // FR-11.2: the event's own managers, the one assigning included: its Event
      // Administrator (or the owning group's managers) and its Coordinators.
      inArray(
        users.id,
        sql`(SELECT ${events.ownerId} FROM ${events} WHERE ${events.id} = ${eventId} AND ${events.ownerId} IS NOT NULL)`,
      ),
      inArray(
        users.id,
        sql`(SELECT ${eventRoles.userId} FROM ${eventRoles} WHERE ${eventRoles.eventId} = ${eventId} AND ${eventRoles.role} = 'coordinator')`,
      ),
      inArray(
        users.id,
        sql`(SELECT ${groupMembers.userId} FROM ${groupMembers} JOIN ${events} ON ${events.ownerGroupId} = ${groupMembers.groupId} WHERE ${events.id} = ${eventId} AND ${groupMembers.role} = 'manager' AND ${groupMembers.status} = 'active')`,
      ),
    ),
  )!;
}

/** Request status follows assignments: Assigned while they have one, else back to Pending. */
export async function syncRequestStatus(tx: Db, eventId: string, userId: string) {
  const [request] = await tx
    .select({ id: eventRequests.id, status: eventRequests.status })
    .from(eventRequests)
    .where(and(eq(eventRequests.eventId, eventId), eq(eventRequests.userId, userId)));
  if (!request || request.status === 'withdrawn') return;
  const [{ count } = { count: 0 }] = await tx
    .select({ count: sql<number>`count(*)::int` })
    .from(assignments)
    .where(and(eq(assignments.eventId, eventId), eq(assignments.userId, userId)));
  const next = count > 0 ? 'assigned' : request.status === 'assigned' ? 'pending' : request.status;
  if (next !== request.status)
    await tx.update(eventRequests).set({ status: next }).where(eq(eventRequests.id, request.id));
}

/** Each station's required gear against the gear its assigned operators offered (FR-6.4). */
async function gearCoverage(db: Db, eventId: string): Promise<Map<string, GearCoverage[]>> {
  const required = await db
    .select({
      stationId: stationGear.stationId,
      categoryId: stationGear.categoryId,
      categoryName: gearCategories.name,
      icon: gearCategories.icon,
      quantity: stationGear.quantity,
    })
    .from(stationGear)
    .innerJoin(stations, eq(stations.id, stationGear.stationId))
    .innerJoin(gearCategories, eq(gearCategories.id, stationGear.categoryId))
    .where(eq(stations.eventId, eventId))
    .orderBy(asc(stationGear.sortOrder));
  const offered = await db
    .select({
      stationId: assignments.stationId,
      categoryId: gearItems.categoryId,
      quantity: sql<number>`sum(${gearItems.quantity})::int`,
    })
    .from(assignments)
    .innerJoin(
      eventRequests,
      and(
        eq(eventRequests.eventId, assignments.eventId),
        eq(eventRequests.userId, assignments.userId),
      ),
    )
    .innerJoin(requestGear, eq(requestGear.requestId, eventRequests.id))
    .innerJoin(gearItems, eq(gearItems.id, requestGear.gearItemId))
    .where(eq(assignments.eventId, eventId))
    .groupBy(assignments.stationId, gearItems.categoryId);
  // FR-11.10: gear helpers bring counts too.
  const fromHelpers = await db
    .select({
      stationId: assignments.stationId,
      categoryId: helperGear.categoryId,
      quantity: sql<number>`sum(${helperGear.quantity})::int`,
    })
    .from(assignments)
    .innerJoin(helperGear, eq(helperGear.helperId, assignments.helperId))
    .where(eq(assignments.eventId, eventId))
    .groupBy(assignments.stationId, helperGear.categoryId);
  for (const h of fromHelpers) {
    const same = offered.find((o) => o.stationId === h.stationId && o.categoryId === h.categoryId);
    if (same) same.quantity += h.quantity;
    else offered.push(h);
  }
  const result = new Map<string, GearCoverage[]>();
  for (const r of required) {
    const list = result.get(r.stationId) ?? [];
    list.push({
      categoryId: r.categoryId,
      categoryName: r.categoryName,
      icon: knownIcon(r.icon),
      required: r.quantity,
      offered:
        offered.find((o) => o.stationId === r.stationId && o.categoryId === r.categoryId)
          ?.quantity ?? 0,
    });
    result.set(r.stationId, list);
  }
  return result;
}

/** All requests for the event, for review (FR-11.1). */
async function requestReviews(
  db: Db,
  viewer: Actor,
  eventId: string,
  managers: Set<string>,
  assignedStations: Map<string, string[]>,
): Promise<RequestReview[]> {
  const rows = await db
    .select({ request: eventRequests, person: personColumns })
    .from(eventRequests)
    .innerJoin(users, eq(users.id, eventRequests.userId))
    .where(eq(eventRequests.eventId, eventId))
    .orderBy(asc(users.fullName));
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.request.id);
  const chosen = await db
    .select({
      requestId: requestStations.requestId,
      id: stations.id,
      number: stations.number,
      name: stations.name,
    })
    .from(requestStations)
    .innerJoin(stations, eq(stations.id, requestStations.stationId))
    .where(inArray(requestStations.requestId, ids))
    .orderBy(asc(requestStations.rank));
  const gear = await db
    .select({
      requestId: requestGear.requestId,
      id: gearItems.id,
      description: gearItems.description,
      categoryName: gearCategories.name,
      categoryId: gearItems.categoryId,
      icon: gearCategories.icon,
      quantity: gearItems.quantity,
    })
    .from(requestGear)
    .innerJoin(gearItems, eq(gearItems.id, requestGear.gearItemId))
    .innerJoin(gearCategories, eq(gearCategories.id, gearItems.categoryId))
    .where(inArray(requestGear.requestId, ids))
    .orderBy(asc(gearCategories.sortOrder));
  return rows.map(({ request, person }) => {
    const assignedStationIds = assignedStations.get(person.id) ?? [];
    return {
      ...member(viewer, eventId, person, managers, assignedStationIds.length > 0),
      id: request.id,
      availability: request.availability,
      status: request.status,
      availableFrom: request.availableFrom?.toISOString() ?? null,
      availableUntil: request.availableUntil?.toISOString() ?? null,
      stations: chosen
        .filter((c) => c.requestId === request.id)
        .map(({ id, number, name }) => ({ id, number, name })),
      anyStation: request.anyStation,
      gear: gear
        .filter((g) => g.requestId === request.id)
        .map(({ requestId: _, description, categoryName, icon, ...g }) => ({
          ...g,
          description: description ?? categoryName,
          icon: knownIcon(icon),
        })),
      notes: request.notes,
      updatedAt: request.updatedAt.toISOString(),
      assignedStationIds,
    };
  });
}

/** Stations with their assignments and gear coverage, and (for managers) the requests. */
export async function loadStaffing(db: Database, viewer: Actor, event: Event): Promise<Staffing> {
  const canManage = can.manageEvent(viewer, event.id);
  const managers = await managerIds(db, event.id);
  const stationList = await listStations(db, event.id);
  const rows = await db
    .select({
      id: assignments.id,
      stationId: assignments.stationId,
      startsAt: assignments.startsAt,
      endsAt: assignments.endsAt,
      attendance: assignments.attendance,
      person: personColumns,
    })
    .from(assignments)
    .innerJoin(users, eq(users.id, assignments.userId))
    .where(eq(assignments.eventId, event.id))
    .orderBy(asc(assignments.startsAt), asc(users.fullName));
  // FR-11.10, FR-11.11: helpers who aren't on HamComms, with their notes and gear
  // only for the event's managers and the helper's group's members.
  const helperRows = await db
    .select({
      id: assignments.id,
      stationId: assignments.stationId,
      startsAt: assignments.startsAt,
      endsAt: assignments.endsAt,
      attendance: assignments.attendance,
      helper: helpers,
    })
    .from(assignments)
    .innerJoin(helpers, eq(helpers.id, assignments.helperId))
    .where(eq(assignments.eventId, event.id))
    .orderBy(asc(assignments.startsAt), asc(helpers.fullName));
  const helperGearNames = await helperGearByHelper(
    db,
    helperRows.map((r) => r.helper.id),
  );
  const coverage = await gearCoverage(db, event.id);
  const assignedStations = new Map<string, string[]>();
  for (const r of rows)
    assignedStations.set(r.person.id, [...(assignedStations.get(r.person.id) ?? []), r.stationId]);
  const helperAssignment = (r: (typeof helperRows)[number]): StaffAssignment => {
    const details = seesHelperDetails(viewer, event.id, r.helper.groupId);
    return {
      id: r.id,
      userId: null,
      fullName: r.helper.fullName,
      callsign: r.helper.callsign,
      phone: details ? r.helper.mobilePhone : null,
      email: null,
      helper: {
        id: r.helper.id,
        notes: details ? r.helper.notes : null,
        gear: details ? (helperGearNames.get(r.helper.id) ?? []) : null,
      },
      startsAt: r.startsAt.toISOString(),
      endsAt: r.endsAt.toISOString(),
      attendance: r.attendance,
    };
  };
  return {
    canManage,
    stations: stationList.map((s) => ({
      ...s,
      assignments: [
        ...rows
          .filter((r) => r.stationId === s.id)
          .map((r): StaffAssignment => ({
            id: r.id,
            ...member(viewer, event.id, r.person, managers, true),
            helper: null,
            startsAt: r.startsAt.toISOString(),
            endsAt: r.endsAt.toISOString(),
            attendance: r.attendance,
          })),
        ...helperRows.filter((r) => r.stationId === s.id).map(helperAssignment),
      ].sort(
        (a, b) => a.startsAt.localeCompare(b.startsAt) || a.fullName.localeCompare(b.fullName),
      ),
      gearCoverage: coverage.get(s.id) ?? [],
    })),
    requests: canManage
      ? await requestReviews(db, viewer, event.id, managers, assignedStations)
      : null,
  };
}

const twoDigits = (n: number) => String(n).padStart(2, '0');

/** A span of time; `end` is exclusive. */
export interface Interval {
  start: Date;
  end: Date;
}

const overlaps = (a: Interval, b: Interval) => a.start < b.end && b.start < a.end;

/** The overlap of two spans, or null. */
export function intersect(a: Interval, b: Interval): Interval | null {
  const start = a.start > b.start ? a.start : b.start;
  const end = a.end < b.end ? a.end : b.end;
  return start < end ? { start, end } : null;
}

type RequestRow = typeof eventRequests.$inferSelect;

/** The hours asked about, cut down to the operator's stated availability (null if none overlap). */
export function suggestedShift(wanted: Interval, request: RequestRow | undefined): Interval | null {
  if (!request?.availableFrom || !request.availableUntil) return wanted;
  return intersect(wanted, { start: request.availableFrom, end: request.availableUntil });
}

/**
 * FR-11.4: what's wrong with giving these people these hours at this station,
 * keyed by user. Overlaps use PostgreSQL ranges (TR-4.9) and cover every event.
 */
export async function assignmentWarnings(
  db: Db,
  viewer: Actor,
  event: Event,
  stationId: string,
  shifts: Map<string, Interval>,
  exceptAssignmentId?: string,
): Promise<Map<string, AssignmentWarning[]>> {
  const userIds = [...shifts.keys()];
  const result = new Map<string, AssignmentWarning[]>(userIds.map((id) => [id, []]));
  if (userIds.length === 0) return result;
  const add = (userId: string, warning: AssignmentWarning) => result.get(userId)?.push(warning);
  const all = [...shifts.values()];
  const hull: Interval = {
    start: new Date(Math.min(...all.map((i) => i.start.getTime()))),
    end: new Date(Math.max(...all.map((i) => i.end.getTime()))),
  };

  const overlapping = await db.execute<{
    user_id: string;
    number: number;
    name: string;
    starts_at: Date;
    ends_at: Date;
    event_id: string;
    event_name: string;
    time_zone: string;
  }>(sql`
    SELECT a.user_id, s.number, s.name, a.starts_at, a.ends_at, r.id AS event_id, r.name AS event_name, r.time_zone
    FROM assignments a
    JOIN stations s ON s.id = a.station_id
    JOIN events r ON r.id = a.event_id
    WHERE a.user_id IN (${sql.join(
      userIds.map((id) => sql`${id}`),
      sql`, `,
    )})
      AND a.station_id <> ${stationId}
      ${exceptAssignmentId ? sql`AND a.id <> ${exceptAssignmentId}` : sql``}
      AND tstzrange(a.starts_at, a.ends_at) && tstzrange(${hull.start.toISOString()}::timestamptz, ${hull.end.toISOString()}::timestamptz)
    ORDER BY a.starts_at`);
  for (const o of overlapping.rows) {
    const theirs = { start: new Date(o.starts_at), end: new Date(o.ends_at) };
    if (!overlaps(theirs, shifts.get(o.user_id)!)) continue;
    // TR-5.21: another event's name and stations only when the viewer manages it too.
    if (o.event_id !== event.id && !managedEventIds(viewer).has(o.event_id)) {
      add(o.user_id, {
        kind: 'overlap',
        message: `Already working another event, ${stationHours(theirs.start, theirs.end, event.timeZone)}.`,
      });
      continue;
    }
    const where = o.event_id === event.id ? '' : ` (${o.event_name})`;
    add(o.user_id, {
      kind: 'overlap',
      message: `Already at ${twoDigits(o.number)} ${o.name}${where}, ${stationHours(theirs.start, theirs.end, o.time_zone)}.`,
    });
  }

  const requests = await db
    .select()
    .from(eventRequests)
    .where(and(eq(eventRequests.eventId, event.id), inArray(eventRequests.userId, userIds)));
  for (const r of requests) {
    const shift = shifts.get(r.userId)!;
    if (r.status === 'withdrawn')
      add(r.userId, { kind: 'withdrawn', message: 'Withdrew their request for this event.' });
    else if (r.availability === 'not_available')
      add(r.userId, { kind: 'not_available', message: 'Said they are not available.' });
    else if (
      r.availableFrom &&
      r.availableUntil &&
      (shift.start < r.availableFrom || shift.end > r.availableUntil)
    )
      add(r.userId, {
        kind: 'outside_availability',
        message: `Available only ${stationHours(r.availableFrom, r.availableUntil, event.timeZone)}.`,
      });
  }
  return result;
}

/**
 * Who could work a station for the hours asked about (by default its whole
 * window), best matches first, each with the hours they'd get (FR-11.2,
 * FR-11.4, FR-6.5).
 */
export async function assignmentCandidates(
  db: Database,
  viewer: Actor,
  event: Event,
  station: StationRow,
  wanted: Interval,
): Promise<AssignmentCandidate[]> {
  const people = await db
    .select(personColumns)
    .from(users)
    .where(assignableWhere(viewer, event.id))
    .orderBy(asc(users.fullName));
  const requests = await db.select().from(eventRequests).where(eq(eventRequests.eventId, event.id));
  const ranks = await db
    .select({ requestId: requestStations.requestId, rank: requestStations.rank })
    .from(requestStations)
    .where(eq(requestStations.stationId, station.id));
  const required = await db
    .select({ categoryId: stationGear.categoryId, name: gearCategories.name })
    .from(stationGear)
    .innerJoin(gearCategories, eq(gearCategories.id, stationGear.categoryId))
    .where(eq(stationGear.stationId, station.id));
  const offered = required.length
    ? await db
        .select({ userId: eventRequests.userId, categoryId: gearItems.categoryId })
        .from(requestGear)
        .innerJoin(eventRequests, eq(eventRequests.id, requestGear.requestId))
        .innerJoin(gearItems, eq(gearItems.id, requestGear.gearItemId))
        .where(eq(eventRequests.eventId, event.id))
    : [];
  const here = await db
    .select({ userId: assignments.userId })
    .from(assignments)
    .where(eq(assignments.stationId, station.id));
  const working = new Set([
    ...requests.map((r) => r.userId),
    ...(
      await db
        .select({ userId: assignments.userId })
        .from(assignments)
        .where(eq(assignments.eventId, event.id))
    ).map((a) => a.userId),
  ]);
  const managers = await managerIds(db, event.id);
  const suggestions = new Map(
    people.map((p) => [
      p.id,
      suggestedShift(
        wanted,
        requests.find((r) => r.userId === p.id),
      ),
    ]),
  );
  const warnings = await assignmentWarnings(
    db,
    viewer,
    event,
    station.id,
    new Map(people.map((p) => [p.id, suggestions.get(p.id) ?? wanted])),
  );

  const candidates = people.map((person): AssignmentCandidate => {
    const request = requests.find((r) => r.userId === person.id);
    const rank = request ? ranks.find((r) => r.requestId === request.id)?.rank : undefined;
    const suggested = suggestions.get(person.id) ?? null;
    return {
      ...member(viewer, event.id, person, managers, false, working.has(person.id)),
      request: request
        ? {
            id: request.id,
            status: request.status,
            availability: request.availability,
            rank: rank === undefined ? null : rank + 1,
            anyStation: request.anyStation,
          }
        : null,
      warnings: warnings.get(person.id) ?? [],
      suggested: suggested
        ? { startsAt: suggested.start.toISOString(), endsAt: suggested.end.toISOString() }
        : null,
      gearMatches: required
        .filter((g) => offered.some((o) => o.userId === person.id && o.categoryId === g.categoryId))
        .map((g) => g.name),
      assignedHere: here.some((h) => h.userId === person.id),
    };
  });
  // Requested this station (by preference), then any station, then other requests, then everyone else.
  const order = (c: AssignmentCandidate) => {
    const r = c.request;
    if (!r || r.status === 'withdrawn' || r.availability === 'not_available') return 4000;
    if (r.rank !== null) return r.rank;
    if (r.anyStation) return 1000;
    return 2000;
  };
  return candidates.sort((a, b) => order(a) - order(b) || a.warnings.length - b.warnings.length);
}

/** Locks a station row for the rest of the transaction (TR-4.6). */
export async function lockStation(tx: Transaction, eventId: string, stationId: string) {
  const [station] = await tx
    .select()
    .from(stations)
    .where(and(eq(stations.id, stationId), eq(stations.eventId, eventId)))
    .for('update');
  return station ?? null;
}

/** The shifts at a station, optionally leaving one assignment out. */
export async function stationShifts(tx: Db, stationId: string, exceptAssignmentId?: string) {
  const rows = await tx
    .select({ id: assignments.id, start: assignments.startsAt, end: assignments.endsAt })
    .from(assignments)
    .where(
      and(
        eq(assignments.stationId, stationId),
        exceptAssignmentId ? ne(assignments.id, exceptAssignmentId) : undefined,
      ),
    );
  return rows;
}

/** The most shifts on duty at once. */
export function maxConcurrent(shifts: Interval[]) {
  return Math.max(
    0,
    ...shifts.map((s) => shifts.filter((o) => o.start <= s.start && s.start < o.end).length),
  );
}

/** TR-4.6: whether another shift fits without more than `slots` on duty at once. */
export function shiftFits(existing: Interval[], added: Interval, slots: number) {
  return fitsCapacity(
    existing.map((e) => ({ start: e.start.getTime(), end: e.end.getTime() })),
    { start: added.start.getTime(), end: added.end.getTime() },
    slots,
  );
}

/** Emails of people assigned to an event, or to one station of it. */
export async function assignedPeople(db: Db, eventId: string, stationId?: string) {
  return db
    .selectDistinct({ id: users.id, email: users.email })
    .from(assignments)
    .innerJoin(users, eq(users.id, assignments.userId))
    .where(
      and(
        eq(assignments.eventId, eventId),
        stationId ? eq(assignments.stationId, stationId) : undefined,
        isNull(users.deactivatedAt),
      ),
    );
}

/** The event's Coordinators' email addresses. */
export async function coordinatorEmails(db: Db, eventId: string) {
  const rows = await db
    .select({ email: users.email })
    .from(eventRoles)
    .innerJoin(users, eq(users.id, eventRoles.userId))
    .where(
      and(
        eq(eventRoles.eventId, eventId),
        eq(eventRoles.role, 'coordinator'),
        isNull(users.deactivatedAt),
      ),
    );
  return rows.map((r) => r.email);
}

/** Each helper's gear as short names ("2 × Battery"), by helper (FR-11.11). */
async function helperGearByHelper(db: Db, helperIds: string[]) {
  const result = new Map<string, string[]>();
  if (helperIds.length === 0) return result;
  const rows = await db
    .select({
      helperId: helperGear.helperId,
      name: gearCategories.name,
      description: helperGear.description,
      quantity: helperGear.quantity,
    })
    .from(helperGear)
    .innerJoin(gearCategories, eq(gearCategories.id, helperGear.categoryId))
    .where(inArray(helperGear.helperId, helperIds))
    .orderBy(asc(gearCategories.name));
  for (const r of rows) {
    const text = `${r.quantity > 1 ? `${r.quantity} × ` : ''}${r.description ?? r.name}`;
    result.set(r.helperId, [...(result.get(r.helperId) ?? []), text]);
  }
  return result;
}

/**
 * FR-11.4, FR-11.10: a helper's own overlapping assignments (helpers have no
 * request, so overlaps are the only warning). Another event's name only when
 * the viewer manages it too (TR-5.21).
 */
export async function helperWarnings(
  db: Db,
  viewer: Actor,
  event: Event,
  stationId: string,
  shifts: Map<string, Interval>,
  exceptAssignmentId?: string,
): Promise<Map<string, AssignmentWarning[]>> {
  const ids = [...shifts.keys()];
  const result = new Map<string, AssignmentWarning[]>(ids.map((id) => [id, []]));
  if (ids.length === 0) return result;
  const rows = await db
    .select({
      helperId: assignments.helperId,
      startsAt: assignments.startsAt,
      endsAt: assignments.endsAt,
      number: stations.number,
      name: stations.name,
      eventId: events.id,
      eventName: events.name,
      timeZone: events.timeZone,
    })
    .from(assignments)
    .innerJoin(stations, eq(stations.id, assignments.stationId))
    .innerJoin(events, eq(events.id, assignments.eventId))
    .where(
      and(
        inArray(assignments.helperId, ids),
        ne(assignments.stationId, stationId),
        exceptAssignmentId ? ne(assignments.id, exceptAssignmentId) : undefined,
      ),
    );
  for (const o of rows) {
    const theirs = { start: o.startsAt, end: o.endsAt };
    const shift = shifts.get(o.helperId!);
    if (!shift || !overlaps(theirs, shift)) continue;
    const mine = o.eventId === event.id || managedEventIds(viewer).has(o.eventId);
    result.get(o.helperId!)?.push({
      kind: 'overlap',
      message: mine
        ? `Already at ${twoDigits(o.number)} ${o.name}${o.eventId === event.id ? '' : ` (${o.eventName})`}, ${stationHours(theirs.start, theirs.end, o.timeZone)}.`
        : `Already working another event, ${stationHours(theirs.start, theirs.end, event.timeZone)}.`,
    });
  }
  return result;
}

/** FR-11.10: helpers of the manager's groups who could work a station. */
export async function helperCandidates(
  db: Database,
  viewer: Actor,
  event: Event,
  station: StationRow,
  wanted: Interval,
): Promise<HelperCandidate[]> {
  const rows = await db
    .select({
      id: helpers.id,
      fullName: helpers.fullName,
      callsign: helpers.callsign,
      groupName: groups.name,
    })
    .from(helpers)
    .leftJoin(groups, eq(groups.id, helpers.groupId))
    .where(assignableHelpersWhere(viewer))
    .orderBy(asc(helpers.fullName));
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.id);
  const needed = await db
    .select({ categoryId: stationGear.categoryId, name: gearCategories.name })
    .from(stationGear)
    .innerJoin(gearCategories, eq(gearCategories.id, stationGear.categoryId))
    .where(eq(stationGear.stationId, station.id));
  const brings = needed.length
    ? await db
        .select({ helperId: helperGear.helperId, categoryId: helperGear.categoryId })
        .from(helperGear)
        .where(inArray(helperGear.helperId, ids))
    : [];
  const here = await db
    .select({ helperId: assignments.helperId })
    .from(assignments)
    .where(and(eq(assignments.stationId, station.id), inArray(assignments.helperId, ids)));
  const warnings = await helperWarnings(
    db,
    viewer,
    event,
    station.id,
    new Map(ids.map((id) => [id, wanted])),
  );
  return rows.map((r) => ({
    helperId: r.id,
    fullName: r.fullName,
    callsign: r.callsign,
    groupName: r.groupName,
    warnings: warnings.get(r.id) ?? [],
    gearMatches: needed
      .filter((g) => brings.some((b) => b.helperId === r.id && b.categoryId === g.categoryId))
      .map((g) => g.name),
    assignedHere: here.some((h) => h.helperId === r.id),
  }));
}
