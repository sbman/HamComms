import { zonedToUtc, type MyEventRequest, type RequestWindow } from '@hamcomms/shared';
import { and, asc, eq, inArray, min } from 'drizzle-orm';
import type { Database } from '../../db/client.ts';
import {
  gearCategories,
  gearItems,
  eventRequests,
  requestGear,
  requestStations,
  stations,
  type Event,
  type EventRequestRow,
} from '../../db/schema/index.ts';
import { knownIcon } from '../gear/gear.service.ts';

/**
 * When the event starts: its first station opening, or midnight at the start of
 * its first day (event time) when it has no stations yet.
 */
export async function eventStart(db: Database, event: Event): Promise<Date> {
  const [first] = await db
    .select({ opensAt: min(stations.opensAt) })
    .from(stations)
    .where(eq(stations.eventId, event.id));
  return first?.opensAt ?? zonedToUtc(`${event.startDate}T00:00`, event.timeZone);
}

/** FR-10.6, FR-10.7: what an operator may do with a request for this event now. */
export function requestWindow(event: Event, start: Date, now = new Date()): RequestWindow {
  if (event.status === 'cancelled')
    return { canCreate: false, canChange: false, reason: 'This event was cancelled.' };
  if (event.status === 'completed' || now >= start)
    return {
      canCreate: false,
      canChange: false,
      reason: 'The event has started, so requests can no longer be made or changed.',
    };
  if (event.status !== 'open')
    return {
      canCreate: false,
      canChange: true,
      reason: 'New requests can be made only while the event is Open for Requests.',
    };
  return { canCreate: true, canChange: true, reason: null };
}

/** The full request, with station preferences and offered gear. */
export async function describeRequest(
  db: Database,
  request: EventRequestRow,
): Promise<MyEventRequest> {
  const chosenStations = await db
    .select({ id: stations.id, number: stations.number, name: stations.name })
    .from(requestStations)
    .innerJoin(stations, eq(stations.id, requestStations.stationId))
    .where(eq(requestStations.requestId, request.id))
    .orderBy(asc(requestStations.rank));
  const gear = await gearOffered(db, [request.id]);
  return {
    id: request.id,
    availability: request.availability,
    status: request.status,
    stations: chosenStations,
    anyStation: request.anyStation,
    gear: gear.map(({ requestId: _, ...item }) => item),
    availableFrom: request.availableFrom?.toISOString() ?? null,
    availableUntil: request.availableUntil?.toISOString() ?? null,
    notes: request.notes,
    updatedAt: request.updatedAt.toISOString(),
  };
}

async function gearOffered(db: Database, requestIds: string[]) {
  if (requestIds.length === 0) return [];
  const rows = await db
    .select({
      requestId: requestGear.requestId,
      id: gearItems.id,
      description: gearItems.description,
      categoryName: gearCategories.name,
      icon: gearCategories.icon,
    })
    .from(requestGear)
    .innerJoin(gearItems, eq(gearItems.id, requestGear.gearItemId))
    .innerJoin(gearCategories, eq(gearCategories.id, gearItems.categoryId))
    .where(inArray(requestGear.requestId, requestIds))
    .orderBy(asc(gearCategories.sortOrder));
  return rows.map(({ categoryName, icon, description, ...row }) => ({
    ...row,
    description: description ?? categoryName,
    icon: knownIcon(icon),
  }));
}

/** The actor's request for an event, if any. */
export async function findRequest(db: Database, eventId: string, userId: string) {
  const [row] = await db
    .select()
    .from(eventRequests)
    .where(and(eq(eventRequests.eventId, eventId), eq(eventRequests.userId, userId)));
  return row ?? null;
}
