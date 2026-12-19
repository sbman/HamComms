import { sql } from 'drizzle-orm';
import { check, index, integer, pgTable, text, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { id, timestamps, timestamptz } from '../columns.ts';
import { users } from './auth.ts';
import { gearCategories } from './gear.ts';
import { groups } from './groups.ts';

/**
 * A helper who isn't on HamComms (FR-11.8): someone a group's managers assign
 * to stations without an account, ham or not. Kept after removal or a match
 * with a new member (FR-11.13, FR-14.7) so their assignments stay as history;
 * `removedAt` hides them, and removal empties the contact details and notes.
 */
export const helpers = pgTable(
  'helpers',
  {
    id: id(),
    /** Null once the group is deleted; the row stays for history. */
    groupId: uuid().references(() => groups.id, { onDelete: 'set null' }),
    fullName: text().notNull(),
    /** Upper case; never one a member holds (checked when saving). */
    callsign: text(),
    mobilePhone: text(),
    notes: text(),
    createdBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    removedAt: timestamptz(),
    /** FR-14.7: the member they turned out to be, once a Group Manager confirmed. */
    mergedIntoUserId: uuid().references(() => users.id, { onDelete: 'set null' }),
    ...timestamps,
  },
  (t) => [
    index('helpers_group_id').on(t.groupId),
    uniqueIndex('helpers_active_callsign_unique')
      .on(t.callsign)
      .where(sql`${t.removedAt} IS NULL AND ${t.callsign} IS NOT NULL`),
  ],
);

/** The gear a helper brings (FR-11.8), counted toward a station's gear (FR-11.10). */
export const helperGear = pgTable(
  'helper_gear',
  {
    id: id(),
    helperId: uuid()
      .notNull()
      .references(() => helpers.id, { onDelete: 'cascade' }),
    categoryId: uuid()
      .notNull()
      .references(() => gearCategories.id),
    description: text(),
    quantity: integer().notNull().default(1),
    ...timestamps,
  },
  (t) => [
    index('helper_gear_helper_id').on(t.helperId),
    check('helper_gear_quantity', sql`${t.quantity} BETWEEN 1 AND 99`),
  ],
);

/**
 * FR-14.7: a new member with a helper's callsign, waiting for the helper's
 * Group Managers to confirm it is the same person.
 */
export const helperMatches = pgTable(
  'helper_matches',
  {
    id: id(),
    helperId: uuid()
      .notNull()
      .references(() => helpers.id, { onDelete: 'cascade' }),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    decision: text({ enum: ['confirmed', 'declined'] }),
    decidedBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    decidedAt: timestamptz(),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('helper_matches_helper_user_unique').on(t.helperId, t.userId),
    check('helper_matches_decision', sql`${t.decision} IN ('confirmed', 'declined')`),
  ],
);

export type Helper = typeof helpers.$inferSelect;
