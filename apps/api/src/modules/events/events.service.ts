import {
  AVAILABILITIES,
  EVENT_STATUSES,
  EVENT_VISIBILITIES,
  REQUEST_STATUSES,
  eventSearchSchema,
  stationGaps,
  type EventDetail,
  type PublicEventSummary,
  type StationCover,
  type EventPerson,
  type EventSummary,
  type GroupRef,
} from '@hamcomms/shared';
import {
  and,
  asc,
  count,
  desc,
  eq,
  exists,
  gte,
  ilike,
  inArray,
  isNotNull,
  isNull,
  lte,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import { z } from 'zod';
import { can, involvedEventIds, visibleEventsWhere, type Actor } from '../../auth/permissions.ts';
import type { Database, DbOrTx } from '../../db/client.ts';
import {
  assignments,
  eventContacts,
  reports,
  eventRequests,
  eventRoles,
  events,
  eventTransfers,
  eventTypes,
  gearCategories,
  gearItems,
  groupMembers,
  groups,
  stationGear,
  stations,
  users,
  type Event,
} from '../../db/schema/index.ts';
import { AppError, forbidden, notFound } from '../../lib/errors.ts';

export const idParams = z.object({ id: z.uuid() });

const groupRefSchema = z.object({ id: z.string(), name: z.string(), verifiedClub: z.boolean() });

const eventPersonSchema = z.object({
  id: z.string(),
  fullName: z.string(),
  callsign: z.string().nullable(),
  email: z.string().optional(),
  mobilePhone: z.string().nullable().optional(),
});

export const eventSummarySchema = z.object({
  id: z.string(),
  name: z.string(),
  startDate: z.string(),
  endDate: z.string(),
  timeZone: z.string(),
  venue: z.string().nullable(),
  status: z.enum(EVENT_STATUSES),
  stationCount: z.number(),
  slotCount: z.number(),
  myRoles: z.array(z.enum(['owner', 'coordinator', 'organizer'])),
  suspended: z.boolean(),
  eventTypeName: z.string(),
  countryCode: z.string().nullable(),
  regionName: z.string().nullable(),
  county: z.string().nullable(),
  locality: z.string().nullable(),
  visibility: z.enum(EVENT_VISIBILITIES),
  ownerGroup: groupRefSchema.nullable(),
  visibleGroup: groupRefSchema.nullable(),
  invited: z.boolean(),
  assigned: z.boolean(),
  distanceKm: z.number().nullable(),
  openPositions: z.number(),
  gearNeeded: z.array(z.string()),
  myRequest: z
    .object({ status: z.enum(REQUEST_STATUSES), availability: z.enum(AVAILABILITIES) })
    .nullable(),
});

export const eventDetailSchema = eventSummarySchema.extend({
  eventTypeId: z.string(),
  location: z.string().nullable(),
  latitude: z.number().nullable(),
  longitude: z.number().nullable(),
  regionCode: z.string().nullable(),
  geocoded: z.boolean(),
  publicListing: z.boolean(),
  reportsShared: z.boolean(),
  earlierYears: z.array(z.object({ id: z.string(), name: z.string(), startDate: z.string() })),
  archived: z.boolean(),
  owner: eventPersonSchema.nullable(),
  suspension: z.object({ at: z.string(), reason: z.string() }).nullable(),
  transfer: z
    .object({ toUserId: z.string(), toName: z.string(), offeredAt: z.string() })
    .nullable(),
  trackingMethod: z.string().nullable(),
  contacts: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      phone: z.string().nullable(),
      email: z.string().nullable(),
      notes: z.string().nullable(),
      userId: z.string().nullable(),
    }),
  ),
  coordinators: z.array(eventPersonSchema),
  organizers: z.array(eventPersonSchema),
  permissions: z.object({
    viewStaffing: z.boolean(),
    viewTeam: z.boolean(),
    manage: z.boolean(),
    administer: z.boolean(),
    linkOrganizers: z.boolean(),
    archive: z.boolean(),
    transfer: z.boolean(),
    suspend: z.boolean(),
  }),
});

/**
 * An event the actor may see (FR-4.9, FR-4.17), or 404. Archived events are
 * hidden from everyone but their Event Administrator and Administrators, who
 * see them read-only (FR-15.4, FR-15.6). Pass `write` for any change: an
 * archived event refuses it, and so does an event with no owner (FR-1.17).
 */
export async function loadEvent(
  db: Database,
  actor: Actor,
  eventId: string,
  options: { write?: boolean } = {},
): Promise<Event> {
  const [event] = await db.select().from(events).where(eq(events.id, eventId));
  if (!event || !can.viewEvent(actor, event)) throw notFound('Event not found.');
  if (event.archivedAt && !can.superviseEvents(actor) && !can.administerEvent(actor, event.id))
    throw notFound('Event not found.');
  if (event.archivedAt && options.write) throw archivedEvent();
  if (!hasOwner(event) && options.write) throw ownerlessEvent();
  return event;
}

/** TR-4.5: an event is owned by a person or a group (FR-17.10); with neither it is read-only. */
export const hasOwner = (event: Pick<Event, 'ownerId' | 'ownerGroupId'>) =>
  event.ownerId !== null || event.ownerGroupId !== null;

/**
 * The people who run an event as its Event Administrators (FR-1.18,
 * FR-17.10): its owner, or the owning group's Group Managers.
 */
export async function eventAdministrators(
  db: DbOrTx,
  event: Pick<Event, 'ownerId' | 'ownerGroupId'>,
): Promise<{ id: string; fullName: string; email: string }[]> {
  const columns = { id: users.id, fullName: users.fullName, email: users.email };
  if (event.ownerId) return db.select(columns).from(users).where(eq(users.id, event.ownerId));
  if (!event.ownerGroupId) return [];
  return db
    .select(columns)
    .from(groupMembers)
    .innerJoin(users, eq(users.id, groupMembers.userId))
    .where(
      and(
        eq(groupMembers.groupId, event.ownerGroupId),
        eq(groupMembers.role, 'manager'),
        eq(groupMembers.status, 'active'),
        isNull(users.deactivatedAt),
        isNull(users.archivedAt),
      ),
    );
}

/** FR-15.6: archived events are read-only until unarchived. */
export const archivedEvent = () =>
  new AppError(409, 'EVENT_ARCHIVED', 'This event is archived. Unarchive it to make changes.');

/** FR-1.17: an event whose Event Administrator gave up the role is read-only until transferred. */
export const ownerlessEvent = () =>
  new AppError(
    409,
    'EVENT_NO_OWNER',
    'This event has no Event Administrator, so it can’t be changed until an Administrator transfers it.',
  );

/** An event the actor manages (FR-1.6, FR-4.2), for making changes. */
export async function loadManagedEvent(db: Database, actor: Actor, eventId: string) {
  const event = await loadEvent(db, actor, eventId, { write: true });
  if (!can.manageEvent(actor, event.id)) throw forbidden();
  return event;
}

/** An event the actor administers (FR-1.18): its own Event Administrator. */
export async function loadAdministeredEvent(
  db: Database,
  actor: Actor,
  eventId: string,
  options: { write?: boolean } = { write: true },
) {
  const event = await loadEvent(db, actor, eventId, options);
  if (!can.administerEvent(actor, event.id))
    throw forbidden('Only the event’s Event Administrator can do that.');
  return event;
}

function myRoles(actor: Actor, eventId: string): EventSummary['myRoles'] {
  return [
    ...(actor.ownedEventIds.has(eventId) ? (['owner'] as const) : []),
    ...(actor.coordinatorEventIds.has(eventId) ? (['coordinator'] as const) : []),
    ...(actor.organizerEventIds.has(eventId) ? (['organizer'] as const) : []),
  ];
}

interface Extras {
  totals: Map<string, { stations: number; slots: number }>;
  requests: Map<string, NonNullable<EventSummary['myRequest']>>;
  typeNames: Map<string, string>;
  groups: Map<string, GroupRef>;
  openPositions: Map<string, number>;
  gear: Map<string, string[]>;
  distances: Map<string, number>;
}

/** A search's starting point (FR-19.1): the member's home, or a place they looked up. */
export interface Origin {
  latitude: number;
  longitude: number;
}

/** `earth_distance` in metres from the origin to the event's point. */
const distanceFrom = (o: Origin) =>
  sql<number>`earth_distance(ll_to_earth(${o.latitude}, ${o.longitude}), ll_to_earth(${events.latitude}, ${events.longitude}))`;

/**
 * FR-19.2: operators still needed. Coverage is over time (shifts), so each
 * station counts the most operators it is short at any one moment.
 */
function stationShortfall(station: StationCover) {
  return stationGaps(station).reduce((most, gap) => Math.max(most, gap.missing), 0);
}

/** Station totals, open positions, gear needed and the actor's own request for each event. */
async function summaryExtras(
  db: Database,
  actor: Actor | null,
  eventIds: string[],
  origin: Origin | null = null,
): Promise<Extras> {
  const extras: Extras = {
    totals: new Map(),
    requests: new Map(),
    typeNames: new Map(),
    groups: new Map(),
    openPositions: new Map(),
    gear: new Map(),
    distances: new Map(),
  };
  if (eventIds.length === 0) return extras;
  // The groups that own the events or limit who sees them (FR-17.10, FR-4.19).
  const groupRows = await db
    .selectDistinct({ id: groups.id, name: groups.name, kind: groups.kind })
    .from(groups)
    .innerJoin(events, or(eq(events.ownerGroupId, groups.id), eq(events.visibleGroupId, groups.id)))
    .where(inArray(events.id, eventIds));
  for (const g of groupRows)
    extras.groups.set(g.id, { id: g.id, name: g.name, verifiedClub: g.kind === 'club' });
  // A short list (FR-4.13); fetched whole.
  for (const t of await db.select({ id: eventTypes.id, name: eventTypes.name }).from(eventTypes))
    extras.typeNames.set(t.id, t.name);

  const stationRows = await db
    .select({
      id: stations.id,
      eventId: stations.eventId,
      opensAt: stations.opensAt,
      closesAt: stations.closesAt,
      slots: stations.slots,
    })
    .from(stations)
    .where(inArray(stations.eventId, eventIds));
  const shiftRows = stationRows.length
    ? await db
        .select({
          stationId: assignments.stationId,
          startsAt: assignments.startsAt,
          endsAt: assignments.endsAt,
        })
        .from(assignments)
        .where(inArray(assignments.eventId, eventIds))
    : [];
  const shifts = new Map<string, { startsAt: string; endsAt: string }[]>();
  for (const a of shiftRows) {
    const list = shifts.get(a.stationId) ?? [];
    list.push({ startsAt: a.startsAt.toISOString(), endsAt: a.endsAt.toISOString() });
    shifts.set(a.stationId, list);
  }
  for (const st of stationRows) {
    const t = extras.totals.get(st.eventId) ?? { stations: 0, slots: 0 };
    extras.totals.set(st.eventId, { stations: t.stations + 1, slots: t.slots + st.slots });
    const short = stationShortfall({
      opensAt: st.opensAt.toISOString(),
      closesAt: st.closesAt.toISOString(),
      slots: st.slots,
      shifts: shifts.get(st.id) ?? [],
    });
    extras.openPositions.set(st.eventId, (extras.openPositions.get(st.eventId) ?? 0) + short);
  }

  // FR-19.2: gear categories needed, by name.
  const gearRows = await db
    .selectDistinct({ eventId: stations.eventId, name: gearCategories.name })
    .from(stationGear)
    .innerJoin(stations, eq(stations.id, stationGear.stationId))
    .innerJoin(gearCategories, eq(gearCategories.id, stationGear.categoryId))
    .where(inArray(stations.eventId, eventIds))
    .orderBy(asc(gearCategories.name));
  for (const g of gearRows)
    extras.gear.set(g.eventId, [...(extras.gear.get(g.eventId) ?? []), g.name]);

  if (origin) {
    const rows = await db
      .select({ id: events.id, metres: distanceFrom(origin) })
      .from(events)
      .where(and(inArray(events.id, eventIds), isNotNull(events.latitude)));
    for (const r of rows) extras.distances.set(r.id, Number(r.metres) / 1000);
  }

  if (!actor) return extras;
  const requests = await db
    .select({
      eventId: eventRequests.eventId,
      status: eventRequests.status,
      availability: eventRequests.availability,
    })
    .from(eventRequests)
    .where(and(eq(eventRequests.userId, actor.userId), inArray(eventRequests.eventId, eventIds)));
  for (const { eventId, ...r } of requests) extras.requests.set(eventId, r);
  return extras;
}

/**
 * FR-20.2, FR-20.3, TR-3.10: the one place public summaries are built. Only
 * the fields listed here leave the server; the event's name, exact dates,
 * venue, town, point, stations, owner and people are never read into them.
 */
export async function buildPublicSummaries(
  db: Database,
  rows: Event[],
): Promise<PublicEventSummary[]> {
  const extras = await summaryExtras(
    db,
    null,
    rows.map((r) => r.id),
  );
  return rows.map((event, i) => {
    const t = extras.totals.get(event.id);
    return {
      key: `e${i + 1}`,
      eventTypeName: extras.typeNames.get(event.eventTypeId) ?? '',
      countryCode: event.countryCode,
      regionName: event.regionName,
      county: event.county,
      month: event.startDate.slice(0, 7),
      days: daysInclusive(event.startDate, event.endDate),
      stationCount: t?.stations ?? 0,
      positions: t?.slots ?? 0,
      openPositions: extras.openPositions.get(event.id) ?? 0,
      gearNeeded: extras.gear.get(event.id) ?? [],
      requestsOpen: event.status === 'open',
    };
  });
}

const daysInclusive = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) + 1;

/**
 * FR-20.2, FR-4.23: upcoming Public events on the public page: listed by
 * their managers, with an owner, not suspended, archived, draft, cancelled
 * or completed.
 */
export const publicListingWhere = () =>
  and(
    eq(events.visibility, 'public'),
    eq(events.publicListing, true),
    inArray(events.status, ['planned', 'open', 'staffed']),
    isNull(events.archivedAt),
    isNull(events.suspendedAt),
    or(isNotNull(events.ownerId), isNotNull(events.ownerGroupId)),
    gte(events.endDate, sql`(now() AT TIME ZONE 'UTC')::date`),
  );

function toSummary(actor: Actor, event: Event, extras: Extras): EventSummary {
  const t = extras.totals.get(event.id);
  return {
    id: event.id,
    name: event.name,
    startDate: event.startDate,
    endDate: event.endDate,
    timeZone: event.timeZone,
    venue: event.venue,
    status: event.status,
    stationCount: t?.stations ?? 0,
    slotCount: t?.slots ?? 0,
    myRoles: myRoles(actor, event.id),
    myRequest: extras.requests.get(event.id) ?? null,
    suspended: event.suspendedAt !== null,
    eventTypeName: extras.typeNames.get(event.eventTypeId) ?? '',
    ownerGroup: (event.ownerGroupId && extras.groups.get(event.ownerGroupId)) || null,
    visibleGroup: (event.visibleGroupId && extras.groups.get(event.visibleGroupId)) || null,
    countryCode: event.countryCode,
    regionName: event.regionName,
    county: event.county,
    locality: event.locality,
    visibility: event.visibility,
    invited: (actor.invitedEventIds ?? []).includes(event.id),
    assigned: (actor.assignedEventIds ?? []).includes(event.id),
    distanceKm: extras.distances.get(event.id) ?? null,
    openPositions: extras.openPositions.get(event.id) ?? 0,
    gearNeeded: extras.gear.get(event.id) ?? [],
  };
}

export type EventSearchInput = z.output<typeof eventSearchSchema>;

/** The search's filters as SQL (FR-19.1); the visibility rule is added by the caller. */
function searchWhere(actor: Actor, search: EventSearchInput, origin: Origin | null) {
  const conditions: (SQL | undefined)[] = [];
  if (search.region) {
    const pattern = `%${search.region.replace(/[%_\\]/g, '\\$&')}%`;
    conditions.push(
      or(
        ilike(events.regionName, pattern),
        ilike(events.county, pattern),
        ilike(events.regionCode, pattern),
        ilike(events.countryCode, search.region),
      ),
    );
  }
  if (search.from) conditions.push(gte(events.endDate, search.from));
  if (search.to) conditions.push(lte(events.startDate, search.to));
  if (search.types.length) conditions.push(inArray(events.eventTypeId, search.types));
  if (search.groupId) conditions.push(eq(events.ownerGroupId, search.groupId));
  if (search.open) conditions.push(eq(events.status, 'open'));
  const needsGear = (categories: SQL) =>
    exists(
      sql`(SELECT 1 FROM ${stationGear} JOIN ${stations} ON ${stations.id} = ${stationGear.stationId}
        WHERE ${stations.eventId} = ${events.id} AND ${stationGear.categoryId} IN ${categories})`,
    );
  if (search.gear.length)
    conditions.push(
      needsGear(
        sql`(${sql.join(
          search.gear.map((g) => sql`${g}`),
          sql`, `,
        )})`,
      ),
    );
  if (search.myGear)
    conditions.push(
      needsGear(
        sql`(SELECT ${gearItems.categoryId} FROM ${gearItems} WHERE ${gearItems.userId} = ${actor.userId})`,
      ),
    );
  if (origin && search.within) {
    // TR-4.12: the GiST index finds the box; the distance trims its corners.
    const metres = search.within * 1000;
    conditions.push(
      isNotNull(events.latitude),
      sql`earth_box(ll_to_earth(${origin.latitude}, ${origin.longitude}), ${metres}) @> ll_to_earth(${events.latitude}, ${events.longitude})`,
      sql`${distanceFrom(origin)} <= ${metres}`,
    );
  }
  return and(...conditions);
}

/**
 * Events the actor can see (FR-4.9, FR-4.17, FR-4.18), found and sorted by
 * the search (FR-19.1, FR-19.2, FR-19.3). With `archived`, the archived
 * events they may open instead (FR-15.4): their own, or every one for
 * Administrators.
 */
export async function listEvents(
  db: Database,
  actor: Actor,
  search: EventSearchInput = eventSearchSchema.parse({}),
  origin: Origin | null = null,
): Promise<EventSummary[]> {
  if (search.archived) {
    const owned = [...actor.ownedEventIds];
    if (!can.superviseEvents(actor) && owned.length === 0) return [];
    return listEventSummaries(
      db,
      actor,
      and(
        isNotNull(events.archivedAt),
        can.superviseEvents(actor) ? undefined : inArray(events.id, owned),
      ),
      'newest',
    );
  }
  // FR-19.6: the member's own events (still through the visibility rule).
  const own = search.mine ? ownEventIds(actor) : null;
  if (own?.length === 0) return [];
  // TR-5.21: the one visibility rule, then the search's filters.
  let list = await listEventSummaries(
    db,
    actor,
    and(
      isNull(events.archivedAt),
      visibleEventsWhere(actor),
      searchWhere(actor, search, origin),
      own ? inArray(events.id, own) : undefined,
    ),
    'soonest',
    origin,
  );
  // A withdrawn request no longer connects the member to an event.
  if (own) list = list.filter(isOwnEvent);
  if (search.needsOperators) list = list.filter((e) => e.openPositions > 0);
  const far = Number.POSITIVE_INFINITY;
  const byDistance = (a: EventSummary, b: EventSummary) =>
    (a.distanceKm ?? far) - (b.distanceKm ?? far);
  if (search.sort === 'distance') list.sort(byDistance);
  if (search.sort === 'mine') {
    // FR-19.3: events of the member's groups first, then those open for requests,
    // then the nearest (or soonest). Nothing is hidden: a member still finds the
    // planned events they work or manage.
    const mine = (e: EventSummary) =>
      [e.ownerGroup?.id, e.visibleGroup?.id].some((id) => id && (actor.groupIds ?? []).includes(id))
        ? 0
        : 1;
    const open = (e: EventSummary) => (e.status === 'open' ? 0 : 1);
    list.sort((a, b) => mine(a) - mine(b) || open(a) - open(b) || (origin ? byDistance(a, b) : 0));
  }
  return list;
}

/** Every event the actor may be connected to (FR-19.6); `isOwnEvent` checks each one. */
const ownEventIds = (actor: Actor) => [
  ...new Set([
    ...actor.ownedEventIds,
    ...actor.coordinatorEventIds,
    ...actor.organizerEventIds,
    ...involvedEventIds(actor),
  ]),
];

/** FR-19.6: what connects a member to an event: a role, an assignment, a request or an invitation. */
export const isOwnEvent = (e: EventSummary) =>
  e.myRoles.length > 0 ||
  e.assigned ||
  e.invited ||
  (e.myRequest !== null && e.myRequest.status !== 'withdrawn');

/** Events matching `where`, as list entries; the caller applies the visibility rule. */
export async function listEventSummaries(
  db: Database,
  actor: Actor,
  where: SQL | undefined,
  order: 'soonest' | 'newest' = 'soonest',
  origin: Origin | null = null,
): Promise<EventSummary[]> {
  const rows = await db
    .select()
    .from(events)
    .where(where)
    .orderBy(order === 'newest' ? desc(events.startDate) : asc(events.startDate), asc(events.name));
  const extras = await summaryExtras(
    db,
    actor,
    rows.map((r) => r.id),
    origin,
  );
  return rows.map((event) => toSummary(actor, event, extras));
}

/** People holding a role in the event, with contact details as the viewer may see them. */
async function eventPeople(
  db: Database,
  viewer: Actor,
  eventId: string,
  role: 'coordinator' | 'organizer',
): Promise<EventPerson[]> {
  const rows = await db
    .select({
      id: users.id,
      fullName: users.fullName,
      callsign: users.callsign,
      email: users.email,
      mobilePhone: users.mobilePhone,
      contactSharing: users.contactSharing,
    })
    .from(eventRoles)
    .innerJoin(users, eq(users.id, eventRoles.userId))
    .where(
      and(
        eq(eventRoles.eventId, eventId),
        eq(eventRoles.role, role),
        isNull(users.archivedAt),
        isNull(users.deactivatedAt),
      ),
    )
    .orderBy(asc(users.fullName));

  return rows.map((row) => {
    const person: EventPerson = { id: row.id, fullName: row.fullName, callsign: row.callsign };
    // Linked Event Organizers are shown only to event managers, who see how to reach them.
    const access =
      role === 'organizer'
        ? 'full'
        : can.seeContact(viewer, {
            id: row.id,
            contactSharing: row.contactSharing,
            workingEventIds: [],
            assignedEventIds: [],
            managedEventIds: [eventId],
          });
    if (access !== 'none') {
      person.email = row.email;
      person.mobilePhone = row.mobilePhone;
    }
    return person;
  });
}

/** The event's Event Administrator, with contact details as the viewer may see them (FR-1.11). */
async function eventOwner(db: Database, viewer: Actor, event: Event): Promise<EventPerson | null> {
  if (!event.ownerId) return null;
  const [row] = await db.select().from(users).where(eq(users.id, event.ownerId));
  if (!row) return null;
  const person: EventPerson = { id: row.id, fullName: row.fullName, callsign: row.callsign };
  const access = can.seeContact(viewer, {
    id: row.id,
    contactSharing: row.contactSharing,
    workingEventIds: [],
    assignedEventIds: [],
    managedEventIds: [event.id],
  });
  if (access !== 'none') {
    person.email = row.email;
    person.mobilePhone = row.mobilePhone;
  }
  return person;
}

/**
 * FR-4.10: the events this one was copied from, newest first (last year's,
 * the year before, …), leaving out any the viewer can't see.
 */
async function earlierYears(db: Database, actor: Actor, event: Event) {
  const found: EventDetail['earlierYears'] = [];
  const seen = new Set([event.id]);
  let nextId = event.copiedFromId;
  while (nextId && !seen.has(nextId) && found.length < 20) {
    seen.add(nextId);
    const [earlier] = await db.select().from(events).where(eq(events.id, nextId));
    if (!earlier) break;
    const archivedHidden =
      earlier.archivedAt && !can.superviseEvents(actor) && !can.administerEvent(actor, earlier.id);
    if (can.viewEvent(actor, earlier) && !archivedHidden)
      found.push({ id: earlier.id, name: earlier.name, startDate: earlier.startDate });
    nextId = earlier.copiedFromId;
  }
  return found;
}

/** Everything on the event page except stations and documents (FR-4.3–4.6, FR-1.5–1.11). */
export async function eventDetail(db: Database, actor: Actor, event: Event): Promise<EventDetail> {
  const extras = await summaryExtras(db, actor, [event.id]);
  const archived = event.archivedAt !== null;
  const writable = !archived && hasOwner(event);
  const manage = can.manageEvent(actor, event.id) && writable;
  const contacts = await db
    .select({
      id: eventContacts.id,
      name: eventContacts.name,
      phone: eventContacts.phone,
      email: eventContacts.email,
      notes: eventContacts.notes,
      userId: eventContacts.userId,
    })
    .from(eventContacts)
    .where(eq(eventContacts.eventId, event.id))
    .orderBy(asc(eventContacts.createdAt));
  const canTransfer = can.transferEvent(actor, event.id) && !archived;
  const seesSuspension = can.manageEvent(actor, event.id) || can.superviseEvents(actor);
  const [offer] = canTransfer
    ? await db
        .select({
          toUserId: eventTransfers.toUserId,
          toName: users.fullName,
          offeredAt: eventTransfers.createdAt,
        })
        .from(eventTransfers)
        .innerJoin(users, eq(users.id, eventTransfers.toUserId))
        .where(eq(eventTransfers.eventId, event.id))
    : [];
  return {
    ...toSummary(actor, event, extras),
    eventTypeId: event.eventTypeId,
    location: event.location,
    latitude: event.latitude,
    longitude: event.longitude,
    regionCode: event.regionCode,
    geocoded: event.geocoded,
    publicListing: event.publicListing,
    reportsShared: event.reportsShared,
    earlierYears: await earlierYears(db, actor, event),
    trackingMethod: event.trackingMethod,
    archived,
    owner: await eventOwner(db, actor, event),
    suspension:
      seesSuspension && event.suspendedAt
        ? { at: event.suspendedAt.toISOString(), reason: event.suspensionReason ?? '' }
        : null,
    transfer: offer ? { ...offer, offeredAt: offer.offeredAt.toISOString() } : null,
    contacts,
    coordinators: await eventPeople(db, actor, event.id, 'coordinator'),
    organizers: manage ? await eventPeople(db, actor, event.id, 'organizer') : [],
    permissions: {
      manage,
      administer: can.administerEvent(actor, event.id) && writable,
      linkOrganizers: can.linkOrganizers(actor, event.id) && writable,
      archive: can.administerEvent(actor, event.id) && hasOwner(event),
      transfer: canTransfer,
      suspend: can.superviseEvents(actor) && !archived,
      viewStaffing: can.viewStaffing(actor, event.id) && !archived,
      viewTeam: can.viewTeam(actor, event.id),
    },
  };
}

/**
 * Records that would be lost by deleting an event (FR-4.11): assignments and
 * after-action reports.
 */
export async function eventHistoryCount(db: Database, eventId: string): Promise<number> {
  const [a] = await db
    .select({ total: count() })
    .from(assignments)
    .where(eq(assignments.eventId, eventId));
  const [r] = await db.select({ total: count() }).from(reports).where(eq(reports.eventId, eventId));
  return (a?.total ?? 0) + (r?.total ?? 0);
}
