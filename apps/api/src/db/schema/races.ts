import { sql } from 'drizzle-orm';
import { check, date, pgTable, text } from 'drizzle-orm/pg-core';
import { RACE_STATUSES } from '@raceorg/shared';
import { archivedAt, id, timestamps } from '../columns.ts';

/** Races (FR-4.3–4.8). Stations, contacts and files are in race-details.ts. */
export const races = pgTable(
  'races',
  {
    id: id(),
    name: text().notNull(),
    startDate: date({ mode: 'string' }).notNull(),
    endDate: date({ mode: 'string' }).notNull(),
    /** IANA time zone, e.g. America/Denver (TR-4.3). */
    timeZone: text().notNull(),
    status: text({ enum: RACE_STATUSES }).notNull().default('planned'),
    venue: text(),
    trackingSystem: text(),
    /** Sanitized rich-text HTML (FR-4.7, FR-4.8, TR-5.15). */
    documentation: text().notNull().default(''),
    guidelines: text().notNull().default(''),
    archivedAt: archivedAt(),
    ...timestamps,
  },
  (t) => [
    check('races_dates', sql`${t.endDate} >= ${t.startDate}`),
    check(
      'races_status',
      sql`${t.status} IN ('planned', 'open', 'staffed', 'completed', 'cancelled')`,
    ),
  ],
);

export type Race = typeof races.$inferSelect;
