import { sql } from 'drizzle-orm';
import { check, index, pgTable, text, uuid } from 'drizzle-orm/pg-core';
import { id, timestamps, timestamptz } from '../columns.ts';
import { users } from './auth.ts';

export const MEMBER_REPORT_SUBJECTS = ['event', 'group', 'member'] as const;

/**
 * FR-21.5: a member tells the Administrators about an event, group or
 * member, e.g. misuse of contact details. The subject's name is kept as it
 * was, so the report stays readable if the subject is removed.
 */
export const memberReports = pgTable(
  'member_reports',
  {
    id: id(),
    reporterId: uuid().references(() => users.id, { onDelete: 'set null' }),
    subjectType: text({ enum: MEMBER_REPORT_SUBJECTS }).notNull(),
    /** The event, group or account reported; no foreign key, so it outlives it. */
    subjectId: uuid(),
    subjectLabel: text().notNull(),
    explanation: text().notNull(),
    resolvedAt: timestamptz(),
    resolvedBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    resolution: text(),
    ...timestamps,
  },
  (t) => [
    index('member_reports_open').on(t.resolvedAt),
    check('member_reports_subject', sql`${t.subjectType} IN ('event', 'group', 'member')`),
  ],
);

export type MemberReport = typeof memberReports.$inferSelect;
