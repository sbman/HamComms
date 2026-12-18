import { integer, pgTable, primaryKey, text } from 'drizzle-orm/pg-core';
import { timestamptz } from '../columns.ts';

/**
 * Emails sent per calendar month (UTC, `YYYY-MM`), for the Usage page
 * (TR-13.9): the job queue deletes finished jobs after a few days.
 */
export const emailMonthCounts = pgTable('email_month_counts', {
  month: text().primaryKey(),
  sent: integer().notNull().default(0),
});

/** FR-16.6: a usage warning emailed to Administrators, once per figure per month. */
export const usageWarnings = pgTable(
  'usage_warnings',
  {
    figure: text().notNull(),
    month: text().notNull(),
    sentAt: timestamptz().notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.figure, t.month] })],
);
