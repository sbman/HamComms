import {
  AVAILABILITIES,
  EVENT_STATUSES,
  REQUEST_STATUSES,
  type EventDetail,
  type EventPerson,
  type EventSummary,
} from '@hamcomms/shared';
import { and, asc, count, eq, inArray, isNull, sum } from 'drizzle-orm';
import { z } from 'zod';
import { can, type Actor } from '../../auth/permissions.ts';
import type { Database } from '../../db/client.ts';
import {
  assignments,
  eventContacts,
  reports,
  eventRequests,
  eventRoles,
  events,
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
  myRoles: z.array(z.enum(['coordinator', 'organizer'])),
  myRequest: z
    .object({ status: z.enum(REQUEST_STATUSES), availability: z.enum(AVAILABILITIES) })
    .nullable(),
});

export const eventDetailSchema = eventSummarySchema.extend({
  archived: z.boolean(),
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
  }),
});

/**
 * An event the actor may see (FR-4.9), or 404. Archived events are hidden from
 * everyone but Administrators, who see them read-only (FR-15.4, FR-15.6).
 * Pass `write` for any change: an archived event refuses it.
 */
export async function loadEvent(
  db: Database,
  actor: Actor,
  eventId: string,
  options: { write?: boolean } = {},
): Promise<Event> {
  const [event] = await db.select().from(events).where(eq(events.id, eventId));
  if (!event || !can.viewEvent(actor, event.id)) throw notFound('Event not found.');
  if (event.archivedAt && !actor.isAdmin) throw notFound('Event not found.');
  if (event.archivedAt && options.write) throw archivedEvent();
  return event;
}

/** FR-15.6: archived events are read-only until unarchived. */
export const archivedEvent = () =>
  new AppError(409, 'EVENT_ARCHIVED', 'This event is archived. Unarchive it to make changes.');

/** An event the actor manages (FR-1.6, FR-4.2), for making changes. */
export async function loadManagedEvent(db: Database, actor: Actor, eventId: string) {
  const event = await loadEvent(db, actor, eventId, { write: true });
  if (!can.manageEvent(actor, event.id)) throw forbidden();
  return event;
}

function myRoles(actor: Actor, eventId: string): EventSummary['myRoles'] {
  return [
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
  };
}

/** Events the actor can see (FR-4.9), soonest first. */
export async function listEvents(db: Database, actor: Actor): Promise<EventSummary[]> {
  const linked = [...actor.organizerEventIds];
  if (actor.kind === 'organizer' && linked.length === 0) return [];
  const rows = await db
    .select()
    .from(events)
    .where(
      and(
        isNull(events.archivedAt),
        actor.kind === 'organizer' ? inArray(events.id, linked) : undefined,
      ),
    )
    .orderBy(asc(events.startDate), asc(events.name));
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
            coordinatorEventIds: [eventId],
          });
    if (access !== 'none') {
      person.email = row.email;
      person.mobilePhone = row.mobilePhone;
    }
    return person;
  });
}

/** Everything on the event page except stations and documents (FR-4.3–4.6, FR-1.5–1.11). */
export async function eventDetail(db: Database, actor: Actor, event: Event): Promise<EventDetail> {
  const extras = await summaryExtras(db, actor, [event.id]);
  const archived = event.archivedAt !== null;
  const manage = can.manageEvent(actor, event.id) && !archived;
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
  return {
    ...toSummary(actor, event, extras),
    trackingMethod: event.trackingMethod,
    archived,
    contacts,
    coordinators: await eventPeople(db, actor, event.id, 'coordinator'),
    organizers: manage ? await eventPeople(db, actor, event.id, 'organizer') : [],
    permissions: {
      manage,
      administer: can.administerEvents(actor),
      linkOrganizers: can.linkOrganizers(actor, event.id),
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
