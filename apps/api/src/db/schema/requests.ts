import { AVAILABILITIES, REQUEST_STATUSES } from '@hamcomms/shared';
import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { id, timestamps, timestamptz } from '../columns.ts';
import { users } from './auth.ts';
import { gearItems } from './gear.ts';
import { stations } from './event-details.ts';
import { events } from './events.ts';

/** An operator's request to work an event (FR-10): one per operator per event. */
export const eventRequests = pgTable(
  'event_requests',
  {
    id: id(),
    eventId: uuid()
      .notNull()
      .references(() => events.id, { onDelete: 'cascade' }),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    availability: text({ enum: AVAILABILITIES }).notNull(),
    /** Will work any station, after any listed preferences (FR-10.2). */
    anyStation: boolean().notNull().default(false),
    status: text({ enum: REQUEST_STATUSES }).notNull().default('pending'),
    /** Partial availability (FR-10.5); both null means the whole event. */
    availableFrom: timestamptz(),
    availableUntil: timestamptz(),
    notes: text(),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('event_requests_event_user_unique').on(t.eventId, t.userId),
    index('event_requests_user_id').on(t.userId),
    check(
      'event_requests_availability',
      sql`${t.availability} IN ('available', 'maybe', 'not_available')`,
    ),
    check(
      'event_requests_status',
      sql`${t.status} IN ('pending', 'assigned', 'not_assigned', 'withdrawn')`,
    ),
    check(
      'event_requests_window',
      sql`(${t.availableFrom} IS NULL) = (${t.availableUntil} IS NULL)
        AND (${t.availableFrom} IS NULL OR ${t.availableUntil} > ${t.availableFrom})`,
    ),
  ],
);

/** Stations requested, in order of preference (FR-10.2). */
export const requestStations = pgTable(
  'request_stations',
  {
    requestId: uuid()
      .notNull()
      .references(() => eventRequests.id, { onDelete: 'cascade' }),
    stationId: uuid()
      .notNull()
      .references(() => stations.id, { onDelete: 'cascade' }),
    rank: integer().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.requestId, t.stationId] }),
    unique('request_stations_rank_unique').on(t.requestId, t.rank),
  ],
);

/** Gear the operator can bring to the event (FR-10.4). */
export const requestGear = pgTable(
  'request_gear',
  {
    requestId: uuid()
      .notNull()
      .references(() => eventRequests.id, { onDelete: 'cascade' }),
    gearItemId: uuid()
      .notNull()
      .references(() => gearItems.id, { onDelete: 'cascade' }),
  },
  (t) => [primaryKey({ columns: [t.requestId, t.gearItemId] })],
);

export type EventRequestRow = typeof eventRequests.$inferSelect;
