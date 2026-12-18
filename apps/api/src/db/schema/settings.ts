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
    /** FR-4.20: event invitations to people without an account, per event manager per week. */
    eventInvitationsPerWeek: integer().notNull().default(50),
    /** FR-3.12, FR-4.20: how old an account must be before it can invite new people. */
    inviteMinAccountDays: integer().notNull().default(14),
    /** FR-3.12: invitations each member may send a week. */
    memberInvitationsPerWeek: integer().notNull().default(10),
    /** FR-18.10: approve U.S. requests automatically when the licence matches (FR-18.4). */
    licenceCheckEnabled: boolean().notNull().default(true),
    /** FR-18.7: days a voucher has to answer before the request goes to review. */
    voucherResponseDays: integer().notNull().default(7),
    /** FR-18.8: days before a declined requester may ask again. */
    requestRetryDays: integer().notNull().default(30),
    /** FR-18.9: days a decided request's details are kept. */
    requestRetentionDays: integer().notNull().default(90),
    /** FR-15.9: the retention policy. Completed or cancelled events are due for archiving… */
    archiveAfterMonths: integer().notNull().default(12),
    /** …and for removal, counted from when they ended. */
    removeAfterYears: integer().notNull().default(5),
    /** Accounts not signed in to for this long are due for closing. */
    dormantAfterYears: integer().notNull().default(3),
    /** Audit entries are kept this long (removed by `hamcomms purge-audit`, TR-4.16). */
    auditKeepYears: integer().notNull().default(3),
    /** FR-15.13, FR-15.15: days between the notice and removal or closing. */
    retentionNoticeDays: integer().notNull().default(30),
    /** FR-20.7: the PayPal page where people donate to the site's running costs; null hides the button. */
    donationUrl: text(),
    /** FR-16.6: the hosting plans' limits, for the Usage page; null where there is none. */
    limitDatabaseGb: integer().notNull().default(15),
    limitStorageGb: integer().notNull().default(10),
    limitEmailsPerMonth: integer(),
    limitClassAOps: integer().notNull().default(1_000_000),
    limitClassBOps: integer().notNull().default(10_000_000),
    /** Percent of a limit at which the Usage page warns and Administrators are emailed. */
    usageWarnPercent: integer().notNull().default(80),
    /** The organization's logo (NFR-3.5), in file storage; null for none. */
    logoKey: text(),
    logoContentType: text(),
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
      'organization_settings_event_invitations',
      sql`${t.eventInvitationsPerWeek} BETWEEN 0 AND 1000`,
    ),
    check('organization_settings_invite_age', sql`${t.inviteMinAccountDays} BETWEEN 0 AND 365`),
    check(
      'organization_settings_member_invitations',
      sql`${t.memberInvitationsPerWeek} BETWEEN 0 AND 1000`,
    ),
    check('organization_settings_voucher_days', sql`${t.voucherResponseDays} BETWEEN 1 AND 60`),
    check('organization_settings_retry_days', sql`${t.requestRetryDays} BETWEEN 0 AND 365`),
    check('organization_settings_archive_months', sql`${t.archiveAfterMonths} BETWEEN 1 AND 120`),
    check('organization_settings_remove_years', sql`${t.removeAfterYears} BETWEEN 1 AND 50`),
    check('organization_settings_dormant_years', sql`${t.dormantAfterYears} BETWEEN 1 AND 50`),
    check('organization_settings_audit_years', sql`${t.auditKeepYears} BETWEEN 1 AND 50`),
    check('organization_settings_notice_days', sql`${t.retentionNoticeDays} BETWEEN 7 AND 365`),
    check('organization_settings_usage_warn', sql`${t.usageWarnPercent} BETWEEN 50 AND 99`),
    check(
      'organization_settings_limits',
      sql`${t.limitDatabaseGb} > 0 AND ${t.limitStorageGb} > 0 AND ${t.limitClassAOps} > 0 AND ${t.limitClassBOps} > 0 AND (${t.limitEmailsPerMonth} IS NULL OR ${t.limitEmailsPerMonth} > 0)`,
    ),
    check(
      'organization_settings_retention_days',
      sql`${t.requestRetentionDays} BETWEEN 7 AND 3650`,
    ),
    check(
      'organization_settings_session_inactivity',
      sql`${t.sessionInactivityMinutes} BETWEEN 5 AND 1440`,
    ),
  ],
);

export type OrganizationSettings = typeof organizationSettings.$inferSelect;
