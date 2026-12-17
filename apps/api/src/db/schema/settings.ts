import { sql } from 'drizzle-orm';
import { boolean, check, integer, pgTable, text } from 'drizzle-orm/pg-core';
import { id, timestamps } from '../columns.ts';

/**
 * Organization-wide settings that change without code changes (NFR-3.5).
 * Always exactly one row: the `singleton` column is unique and must be true.
 */
export const organizationSettings = pgTable(
  'organization_settings',
  {
    id: id(),
    singleton: boolean().notNull().default(true).unique(),
    organizationName: text().notNull().default('HamComms'),
    defaultTimeZone: text().notNull().default('UTC'),
    tshirtSizes: text()
      .array()
      .notNull()
      .default(sql`ARRAY['XS','S','M','L','XL','2XL','3XL']::text[]`),
    invitationExpiryDays: integer().notNull().default(7),
    sessionInactivityMinutes: integer().notNull().default(30),
    /** FR-13.4: how long an author can change an after-action report. */
    reportEditDays: integer().notNull().default(14),
    /** The organization's logo (NFR-3.5), in file storage; null for none. */
    logoKey: text(),
    logoContentType: text(),
    /** FR-2.9: Administrators must use two-step sign-in to have Administrator rights. */
    requireAdminMfa: boolean().notNull().default(false),
    ...timestamps,
  },
  (t) => [
    check('organization_settings_singleton', sql`${t.singleton}`),
    check(
      'organization_settings_invitation_expiry',
      sql`${t.invitationExpiryDays} BETWEEN 1 AND 90`,
    ),
    check('organization_settings_report_edit_days', sql`${t.reportEditDays} BETWEEN 1 AND 365`),
    check(
      'organization_settings_session_inactivity',
      sql`${t.sessionInactivityMinutes} BETWEEN 5 AND 1440`,
    ),
  ],
);

export type OrganizationSettings = typeof organizationSettings.$inferSelect;
