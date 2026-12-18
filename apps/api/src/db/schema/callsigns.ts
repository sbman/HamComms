import { sql } from 'drizzle-orm';
import { check, index, pgTable, text, uuid } from 'drizzle-orm/pg-core';
import { id, timestamps, timestamptz } from '../columns.ts';
import { users } from './auth.ts';

/**
 * Every change of a member's callsign (FR-7.14): who changed it and when,
 * which gives their previous callsigns (FR-7.15), and the licence check of
 * the new callsign, shown to Administrators without blocking the change
 * (FR-7.16). Kept with the account.
 */
export const callsignChanges = pgTable(
  'callsign_changes',
  {
    id: id(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** Upper case. */
    oldCallsign: text().notNull(),
    newCallsign: text().notNull(),
    /** Who made the change: the member, or an Administrator. */
    changedBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    licenceSource: text({ enum: ['callook', 'fcc'] }),
    licenceResult: text({
      enum: ['match', 'name_mismatch', 'not_found', 'inactive', 'unavailable', 'not_checked'],
    }),
    licenceName: text(),
    checkedAt: timestamptz(),
    ...timestamps,
  },
  (t) => [
    index('callsign_changes_user_id').on(t.userId),
    index('callsign_changes_old_callsign').on(t.oldCallsign),
    check(
      'callsign_changes_upper',
      sql`${t.oldCallsign} = upper(${t.oldCallsign}) AND ${t.newCallsign} = upper(${t.newCallsign})`,
    ),
  ],
);

export type CallsignChange = typeof callsignChanges.$inferSelect;
