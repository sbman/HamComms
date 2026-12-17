import { sql } from 'drizzle-orm';
import { check, date, index, pgTable, text, uuid } from 'drizzle-orm/pg-core';
import { EVENT_STATUSES } from '@hamcomms/shared';
import { archivedAt, id, timestamps, timestamptz } from '../columns.ts';
import { users } from './auth.ts';

/** Events (FR-4.3–4.8, FR-4.16, FR-4.17). Stations, contacts and files are in event-details.ts. */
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
    /**
     * The Event Administrator who owns the event (FR-1.18, TR-4.5). Null when
     * the owner gave up the role or had it revoked: the event is then
     * read-only until an Administrator transfers it (FR-1.17). Phase 17 adds
     * a group as the other kind of owner.
     */
    ownerId: uuid().references(() => users.id, { onDelete: 'set null' }),
    /** FR-4.17: hidden from everyone but its managers and Administrators while set. */
    suspendedAt: timestamptz(),
    suspensionReason: text(),
    archivedAt: archivedAt(),
    ...timestamps,
  },
  (t) => [
    index('events_owner_id').on(t.ownerId),
    check('events_suspension', sql`(${t.suspendedAt} IS NULL) = (${t.suspensionReason} IS NULL)`),
    check('events_dates', sql`${t.endDate} >= ${t.startDate}`),
    check(
      'events_status',
      sql`${t.status} IN ('planned', 'open', 'staffed', 'completed', 'cancelled')`,
    ),
  ],
);

export type Event = typeof events.$inferSelect;
