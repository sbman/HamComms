import { timestamp, uuid } from 'drizzle-orm/pg-core';
import { v7 as uuidv7 } from 'uuid';

// Shared column definitions so every table follows the same conventions
// (TR-4.3, TR-4.4, TR-4.7). Column names are converted to snake_case.

/** UUID v7 primary key: unique and roughly time-ordered, which keeps indexes compact. */
export const id = () =>
  uuid()
    .primaryKey()
    .$defaultFn(() => uuidv7());

/** All date-times are stored as timestamptz (UTC). */
export const timestamptz = () => timestamp({ withTimezone: true, mode: 'date' });

export const timestamps = {
  createdAt: timestamptz().notNull().defaultNow(),
  updatedAt: timestamptz()
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
};

/** Archived rows are hidden from everyday queries but never deleted (FR-15). */
export const archivedAt = () => timestamptz();
