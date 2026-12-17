import {
  AVAILABILITIES,
  EVENT_STATUSES,
  REQUEST_STATUSES,
  type EventDetail,
  type EventPerson,
  type EventSummary,
} from '@hamcomms/shared';
import {
  and,
  asc,
  count,
  desc,
  eq,
  inArray,
  isNotNull,
  isNull,
  or,
  sum,
  type SQL,
} from 'drizzle-orm';
import { z } from 'zod';
import { can, managedEventIds, type Actor } from '../../auth/permissions.ts';
import type { Database } from '../../db/client.ts';
import {
  assignments,
  eventContacts,
  reports,
  eventRequests,
  eventRoles,
  events,
  eventTransfers,
  stations,
  users,
  type Event,
} from '../../db/schema/index.ts';
import { AppError, forbidden, notFound } from '../../lib/errors.ts';

export const idParams = z.object({ id: z.uuid() });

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
  myRequest: z
    .object({ status: z.enum(REQUEST_STATUSES), availability: z.enum(AVAILABILITIES) })
    .nullable(),
});

export const eventDetailSchema = eventSummarySchema.extend({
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
  if (event.ownerId === null && options.write) throw ownerlessEvent();
  return event;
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
}

/** Station totals for each event, and the actor's own request for each (FR-9.3). */
async function summaryExtras(db: Database, actor: Actor, eventIds: string[]): Promise<Extras> {
  const extras: Extras = { totals: new Map(), requests: new Map() };
  if (eventIds.length === 0) return extras;
  const totals = await db
    .select({ eventId: stations.eventId, stations: count(), slots: sum(stations.slots) })
    .from(stations)
    .where(inArray(stations.eventId, eventIds))
    .groupBy(stations.eventId);
  for (const r of totals)
    extras.totals.set(r.eventId, { stations: r.stations, slots: Number(r.slots ?? 0) });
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
  };
}

/**
 * Events the actor can see (FR-4.9, FR-4.17), soonest first. With `archived`,
 * the archived events they may open instead (FR-15.4): their own, or every
 * one for Administrators.
 */
export async function listEvents(
  db: Database,
  actor: Actor,
  options: { archived?: boolean } = {},
): Promise<EventSummary[]> {
  const managed = [...managedEventIds(actor)];
  let visible: SQL | undefined;
  if (options.archived) {
    const owned = [...actor.ownedEventIds];
    if (!can.superviseEvents(actor) && owned.length === 0) return [];
    visible = can.superviseEvents(actor) ? undefined : inArray(events.id, owned);
  } else if (!can.superviseEvents(actor)) {
    const linked = [...actor.organizerEventIds];
    if (actor.kind === 'organizer' && linked.length === 0 && managed.length === 0) return [];
    const ordinary =
      actor.kind === 'organizer'
        ? and(inArray(events.id, linked), isNull(events.suspendedAt))
        : isNull(events.suspendedAt);
    // Suspended events stay visible to their managers.
    visible = managed.length ? or(ordinary, inArray(events.id, managed)) : ordinary;
  }
  const rows = await db
    .select()
    .from(events)
    .where(
      and(options.archived ? isNotNull(events.archivedAt) : isNull(events.archivedAt), visible),
    )
    .orderBy(options.archived ? desc(events.startDate) : asc(events.startDate), asc(events.name));
  const extras = await summaryExtras(
    db,
    actor,
    rows.map((r) => r.id),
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

/** Everything on the event page except stations and documents (FR-4.3–4.6, FR-1.5–1.11). */
export async function eventDetail(db: Database, actor: Actor, event: Event): Promise<EventDetail> {
  const extras = await summaryExtras(db, actor, [event.id]);
  const archived = event.archivedAt !== null;
  const writable = !archived && event.ownerId !== null;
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
      archive: can.administerEvent(actor, event.id) && event.ownerId !== null,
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
