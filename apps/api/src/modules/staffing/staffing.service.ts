import { fitsCapacity } from '@raceorg/shared';
import type {
  AssignmentCandidate,
  AssignmentWarning,
  GearCoverage,
  RequestReview,
  StaffMember,
  Staffing,
} from '@raceorg/shared';
import { and, asc, eq, inArray, isNull, ne, sql } from 'drizzle-orm';
import { can, type Actor } from '../../auth/permissions.ts';
import type { Database } from '../../db/client.ts';
import {
  assignments,
  gearCategories,
  gearItems,
  raceRequests,
  raceRoles,
  requestGear,
  requestStations,
  stationGear,
  stations,
  users,
  type Race,
  type StationRow,
} from '../../db/schema/index.ts';
import { stationHours } from '../../email/templates/staffing-emails.ts';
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

/** The race's Coordinators, whose details Race Organizers always see (FR-1.11). */
async function coordinatorIds(db: Db, raceId: string) {
  const rows = await db
    .select({ userId: raceRoles.userId })
    .from(raceRoles)
    .where(and(eq(raceRoles.raceId, raceId), eq(raceRoles.role, 'coordinator')));
  return new Set(rows.map((r) => r.userId));
}

/**
 * Someone working this race, with only the contact details the viewer may see
 * (TR-5.11). Everyone shown here requested or is assigned to the race.
 */
function member(
  viewer: Actor,
  raceId: string,
  person: Person,
  coordinators: Set<string>,
  assigned: boolean,
): StaffMember {
  const access = can.seeContact(viewer, {
    id: person.id,
    contactSharing: person.contactSharing,
    workingRaceIds: [raceId],
    assignedRaceIds: assigned ? [raceId] : [],
    coordinatorRaceIds: coordinators.has(person.id) ? [raceId] : [],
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

/** Request status follows assignments: Assigned while they have one, else back to Pending. */
export async function syncRequestStatus(tx: Db, raceId: string, userId: string) {
  const [request] = await tx
    .select({ id: raceRequests.id, status: raceRequests.status })
    .from(raceRequests)
    .where(and(eq(raceRequests.raceId, raceId), eq(raceRequests.userId, userId)));
  if (!request || request.status === 'withdrawn') return;
  const [{ count } = { count: 0 }] = await tx
    .select({ count: sql<number>`count(*)::int` })
    .from(assignments)
    .where(and(eq(assignments.raceId, raceId), eq(assignments.userId, userId)));
  const next = count > 0 ? 'assigned' : request.status === 'assigned' ? 'pending' : request.status;
  if (next !== request.status)
    await tx.update(raceRequests).set({ status: next }).where(eq(raceRequests.id, request.id));
}

/** Each station's required gear against the gear its assigned operators offered (FR-6.4). */
async function gearCoverage(db: Db, raceId: string): Promise<Map<string, GearCoverage[]>> {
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
    .where(eq(stations.raceId, raceId))
    .orderBy(asc(stationGear.sortOrder));
  const offered = await db
    .select({
      stationId: assignments.stationId,
      categoryId: gearItems.categoryId,
      quantity: sql<number>`sum(${gearItems.quantity})::int`,
    })
    .from(assignments)
    .innerJoin(
      raceRequests,
      and(eq(raceRequests.raceId, assignments.raceId), eq(raceRequests.userId, assignments.userId)),
    )
    .innerJoin(requestGear, eq(requestGear.requestId, raceRequests.id))
    .innerJoin(gearItems, eq(gearItems.id, requestGear.gearItemId))
    .where(eq(assignments.raceId, raceId))
    .groupBy(assignments.stationId, gearItems.categoryId);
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

/** All requests for the race, for review (FR-11.1). */
async function requestReviews(
  db: Db,
  viewer: Actor,
  raceId: string,
  coordinators: Set<string>,
  assignedStations: Map<string, string[]>,
): Promise<RequestReview[]> {
  const rows = await db
    .select({ request: raceRequests, person: personColumns })
    .from(raceRequests)
    .innerJoin(users, eq(users.id, raceRequests.userId))
    .where(eq(raceRequests.raceId, raceId))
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
      ...member(viewer, raceId, person, coordinators, assignedStationIds.length > 0),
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
export async function loadStaffing(db: Database, viewer: Actor, race: Race): Promise<Staffing> {
  const canManage = can.manageRace(viewer, race.id);
  const coordinators = await coordinatorIds(db, race.id);
  const stationList = await listStations(db, race.id);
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
    .where(eq(assignments.raceId, race.id))
    .orderBy(asc(assignments.startsAt), asc(users.fullName));
  const coverage = await gearCoverage(db, race.id);
  const assignedStations = new Map<string, string[]>();
  for (const r of rows)
    assignedStations.set(r.person.id, [...(assignedStations.get(r.person.id) ?? []), r.stationId]);
  return {
    canManage,
    stations: stationList.map((s) => ({
      ...s,
      assignments: rows
        .filter((r) => r.stationId === s.id)
        .map((r) => ({
          id: r.id,
          ...member(viewer, race.id, r.person, coordinators, true),
          startsAt: r.startsAt.toISOString(),
          endsAt: r.endsAt.toISOString(),
          attendance: r.attendance,
        })),
      gearCoverage: coverage.get(s.id) ?? [],
    })),
    requests: canManage
      ? await requestReviews(db, viewer, race.id, coordinators, assignedStations)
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

type RequestRow = typeof raceRequests.$inferSelect;

/** The hours asked about, cut down to the operator's stated availability (null if none overlap). */
export function suggestedShift(wanted: Interval, request: RequestRow | undefined): Interval | null {
  if (!request?.availableFrom || !request.availableUntil) return wanted;
  return intersect(wanted, { start: request.availableFrom, end: request.availableUntil });
}

/**
 * FR-11.4: what's wrong with giving these people these hours at this station,
 * keyed by user. Overlaps use PostgreSQL ranges (TR-4.9) and cover every race.
 */
export async function assignmentWarnings(
  db: Db,
  race: Race,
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
    race_name: string;
    time_zone: string;
  }>(sql`
    SELECT a.user_id, s.number, s.name, a.starts_at, a.ends_at, r.name AS race_name, r.time_zone
    FROM assignments a
    JOIN stations s ON s.id = a.station_id
    JOIN races r ON r.id = a.race_id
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
    const where = o.race_name === race.name ? '' : ` (${o.race_name})`;
    add(o.user_id, {
      kind: 'overlap',
      message: `Already at ${twoDigits(o.number)} ${o.name}${where}, ${stationHours(theirs.start, theirs.end, o.time_zone)}.`,
    });
  }

  const requests = await db
    .select()
    .from(raceRequests)
    .where(and(eq(raceRequests.raceId, race.id), inArray(raceRequests.userId, userIds)));
  for (const r of requests) {
    const shift = shifts.get(r.userId)!;
    if (r.status === 'withdrawn')
      add(r.userId, { kind: 'withdrawn', message: 'Withdrew their request for this race.' });
    else if (r.availability === 'not_available')
      add(r.userId, { kind: 'not_available', message: 'Said they are not available.' });
    else if (
      r.availableFrom &&
      r.availableUntil &&
      (shift.start < r.availableFrom || shift.end > r.availableUntil)
    )
      add(r.userId, {
        kind: 'outside_availability',
        message: `Available only ${stationHours(r.availableFrom, r.availableUntil, race.timeZone)}.`,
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
  race: Race,
  station: StationRow,
  wanted: Interval,
): Promise<AssignmentCandidate[]> {
  const people = await db
    .select(personColumns)
    .from(users)
    .where(and(eq(users.kind, 'operator'), isNull(users.deactivatedAt), isNull(users.archivedAt)))
    .orderBy(asc(users.fullName));
  const requests = await db.select().from(raceRequests).where(eq(raceRequests.raceId, race.id));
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
        .select({ userId: raceRequests.userId, categoryId: gearItems.categoryId })
        .from(requestGear)
        .innerJoin(raceRequests, eq(raceRequests.id, requestGear.requestId))
        .innerJoin(gearItems, eq(gearItems.id, requestGear.gearItemId))
        .where(eq(raceRequests.raceId, race.id))
    : [];
  const here = await db
    .select({ userId: assignments.userId })
    .from(assignments)
    .where(eq(assignments.stationId, station.id));
  const coordinators = await coordinatorIds(db, race.id);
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
    race,
    station.id,
    new Map(people.map((p) => [p.id, suggestions.get(p.id) ?? wanted])),
  );

  const candidates = people.map((person): AssignmentCandidate => {
    const request = requests.find((r) => r.userId === person.id);
    const rank = request ? ranks.find((r) => r.requestId === request.id)?.rank : undefined;
    const suggested = suggestions.get(person.id) ?? null;
    return {
      ...member(viewer, race.id, person, coordinators, false),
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
export async function lockStation(tx: Transaction, raceId: string, stationId: string) {
  const [station] = await tx
    .select()
    .from(stations)
    .where(and(eq(stations.id, stationId), eq(stations.raceId, raceId)))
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

/** Emails of people assigned to a race, or to one station of it. */
export async function assignedPeople(db: Db, raceId: string, stationId?: string) {
  return db
    .selectDistinct({ id: users.id, email: users.email })
    .from(assignments)
    .innerJoin(users, eq(users.id, assignments.userId))
    .where(
      and(
        eq(assignments.raceId, raceId),
        stationId ? eq(assignments.stationId, stationId) : undefined,
        isNull(users.deactivatedAt),
      ),
    );
}

/** The race's Coordinators' email addresses. */
export async function coordinatorEmails(db: Db, raceId: string) {
  const rows = await db
    .select({ email: users.email })
    .from(raceRoles)
    .innerJoin(users, eq(users.id, raceRoles.userId))
    .where(
      and(
        eq(raceRoles.raceId, raceId),
        eq(raceRoles.role, 'coordinator'),
        isNull(users.deactivatedAt),
      ),
    );
  return rows.map((r) => r.email);
}
