import { sql } from 'drizzle-orm';
import { check, date, pgTable, text } from 'drizzle-orm/pg-core';
import { archivedAt, id, timestamps } from '../columns.ts';

export const RACE_STATUSES = ['planned', 'open', 'staffed', 'completed', 'cancelled'] as const;

/**
 * Races. Phase 3 needs only enough to scope Race Coordinators and Race
 * Organizers; Phase 5 adds the full race details (FR-4).
 */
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
