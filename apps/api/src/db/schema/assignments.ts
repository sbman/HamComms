import { index, pgTable, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { id, timestamps } from '../columns.ts';
import { users } from './auth.ts';
import { stations } from './race-details.ts';
import { races } from './races.ts';

/**
 * An operator assigned to a slot at a station (FR-11.2). An assignment covers
 * the station's whole open window. `raceId` is kept for simple race-wide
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
    /** The race manager who made or last moved the assignment. */
    assignedBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('assignments_station_user_unique').on(t.stationId, t.userId),
    index('assignments_race_id').on(t.raceId),
    index('assignments_user_id').on(t.userId),
  ],
);

export type AssignmentRow = typeof assignments.$inferSelect;
