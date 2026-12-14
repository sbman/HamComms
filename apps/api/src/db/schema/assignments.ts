import { sql } from 'drizzle-orm';
import { ATTENDANCE } from '@raceorg/shared';
import { check, index, pgTable, text, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { id, timestamps, timestamptz } from '../columns.ts';
import { users } from './auth.ts';
import { stations } from './race-details.ts';
import { races } from './races.ts';

/**
 * An operator assigned to a slot at a station (FR-11.2), for a shift within the
 * station's open window. Shifts may share a slot as long as no more than the
 * station's slots overlap at any moment. `raceId` is kept for simple race-wide
 * queries; it always matches the station's race.
 */
export const assignments = pgTable(
  'assignments',
  {
    id: id(),
    raceId: uuid()
      .notNull()
      .references(() => races.id, { onDelete: 'cascade' }),
    stationId: uuid()
      .notNull()
      .references(() => stations.id, { onDelete: 'cascade' }),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    startsAt: timestamptz().notNull(),
    endsAt: timestamptz().notNull(),
    /** Marked by a race manager after the race (FR-14.4); null until then. */
    attendance: text({ enum: ATTENDANCE }),
    /** The race manager who made or last moved the assignment. */
    assignedBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('assignments_station_user_unique').on(t.stationId, t.userId),
    index('assignments_race_id').on(t.raceId),
    index('assignments_user_id').on(t.userId),
    check('assignments_shift', sql`${t.endsAt} > ${t.startsAt}`),
    check('assignments_attendance', sql`${t.attendance} IN ('worked', 'no_show')`),
  ],
);

export type AssignmentRow = typeof assignments.$inferSelect;
