import { sql } from 'drizzle-orm';
import { check, date, pgTable, text } from 'drizzle-orm/pg-core';
import { EVENT_STATUSES } from '@hamcomms/shared';
import { archivedAt, id, timestamps } from '../columns.ts';

/** Events (FR-4.3–4.8). Stations, contacts and files are in event-details.ts. */
export const events = pgTable(
  'events',
  {
    id: id(),
    name: text().notNull(),
    startDate: date({ mode: 'string' }).notNull(),
    endDate: date({ mode: 'string' }).notNull(),
    /** IANA time zone, e.g. America/Denver (TR-4.3). */
    timeZone: text().notNull(),
    status: text({ enum: EVENT_STATUSES }).notNull().default('planned'),
    venue: text(),
    trackingMethod: text(),
    /** Sanitized rich-text HTML (FR-4.7, FR-4.8, TR-5.15). */
    documentation: text().notNull().default(''),
    guidelines: text().notNull().default(''),
    archivedAt: archivedAt(),
    ...timestamps,
  },
  (t) => [
    check('events_dates', sql`${t.endDate} >= ${t.startDate}`),
    check(
      'events_status',
      sql`${t.status} IN ('planned', 'open', 'staffed', 'completed', 'cancelled')`,
    ),
  ],
);

export type Event = typeof events.$inferSelect;
