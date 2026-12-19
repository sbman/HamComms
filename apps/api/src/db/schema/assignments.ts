import { sql } from 'drizzle-orm';
import { ATTENDANCE } from '@hamcomms/shared';
import { check, index, pgTable, text, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { id, timestamps, timestamptz } from '../columns.ts';
import { users } from './auth.ts';
import { stations } from './event-details.ts';
import { events } from './events.ts';
import { helpers } from './helpers.ts';

/**
 * An operator, or a helper who isn't on HamComms (FR-11.10), assigned to a slot at a station (FR-11.2), for a shift within the
 * station's open window. Shifts may share a slot as long as no more than the
 * station's slots overlap at any moment. `eventId` is kept for simple event-wide
 * queries; it always matches the station's event.
 */
export const assignments = pgTable(
  'assignments',
  {
    id: id(),
    eventId: uuid()
      .notNull()
      .references(() => events.id, { onDelete: 'cascade' }),
    stationId: uuid()
      .notNull()
      .references(() => stations.id, { onDelete: 'cascade' }),
    /** A member, or (FR-11.10) a helper who isn't on HamComms: exactly one of the two. */
    userId: uuid().references(() => users.id, { onDelete: 'cascade' }),
    helperId: uuid().references(() => helpers.id),
    startsAt: timestamptz().notNull(),
    endsAt: timestamptz().notNull(),
    /** Marked by an event manager after the event (FR-14.4); null until then. */
    attendance: text({ enum: ATTENDANCE }),
    /** The event manager who made or last moved the assignment. */
    assignedBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('assignments_station_user_unique').on(t.stationId, t.userId),
    uniqueIndex('assignments_station_helper_unique').on(t.stationId, t.helperId),
    index('assignments_helper_id').on(t.helperId),
    check('assignments_person', sql`(${t.userId} IS NULL) <> (${t.helperId} IS NULL)`),
    index('assignments_event_id').on(t.eventId),
    index('assignments_user_id').on(t.userId),
    check('assignments_shift', sql`${t.endsAt} > ${t.startsAt}`),
    check('assignments_attendance', sql`${t.attendance} IN ('worked', 'no_show')`),
  ],
);

export type AssignmentRow = typeof assignments.$inferSelect;
