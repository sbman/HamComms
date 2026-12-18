import { sql } from 'drizzle-orm';
import { check, date, index, pgTable, text, uuid } from 'drizzle-orm/pg-core';
import { id, timestamps, timestamptz } from '../columns.ts';
import { invitations, users } from './auth.ts';

export const INVITATION_REQUEST_STATUSES = [
  'unconfirmed',
  'checking',
  'vouching',
  'review',
  'approved',
  'declined',
] as const;

/** How an account was approved (FR-18.9). */
export const APPROVAL_METHODS = ['licence', 'voucher', 'invitation', 'admin'] as const;

/**
 * Requests for an invitation from people without an account (FR-18.1–FR-18.9).
 * A request's details are deleted a while after its decision; the approval
 * record stays on the invitation and the account.
 */
export const invitationRequests = pgTable(
  'invitation_requests',
  {
    id: id(),
    fullName: text().notNull(),
    /** Upper case. */
    callsign: text().notNull(),
    email: text().notNull(),
    /** ISO 3166-1 alpha-2; decides whether the U.S. licence check applies (TR-13.5). */
    countryCode: text().notNull(),
    voucherCallsign: text(),
    note: text(),
    status: text({ enum: INVITATION_REQUEST_STATUSES }).notNull().default('unconfirmed'),
    /** FR-18.2: the email confirmation link, stored as a hash. */
    confirmTokenHash: text().unique(),
    confirmedAt: timestamptz(),
    /** FR-18.4, TR-13.4: which source answered, and what. */
    licenceSource: text({ enum: ['callook', 'fcc'] }),
    licenceResult: text({
      enum: ['match', 'name_mismatch', 'not_found', 'inactive', 'unavailable', 'not_checked'],
    }),
    licenceName: text(),
    /** FR-18.6: the member asked to vouch, and their answer. */
    voucherId: uuid().references(() => users.id, { onDelete: 'set null' }),
    voucherAskedAt: timestamptz(),
    voucherAnswer: text({ enum: ['vouched', 'declined', 'too_new', 'no_answer', 'not_found'] }),
    voucherAnsweredAt: timestamptz(),
    approvalMethod: text({ enum: APPROVAL_METHODS }),
    decidedBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    decidedAt: timestamptz(),
    declineReason: text(),
    invitationId: uuid().references(() => invitations.id, { onDelete: 'set null' }),
    ...timestamps,
  },
  (t) => [
    index('invitation_requests_email').on(sql`lower(${t.email})`),
    index('invitation_requests_status').on(t.status),
    index('invitation_requests_voucher_id').on(t.voucherId),
    check(
      'invitation_requests_status',
      sql`${t.status} IN ('unconfirmed', 'checking', 'vouching', 'review', 'approved', 'declined')`,
    ),
    check('invitation_requests_callsign_upper', sql`${t.callsign} = upper(${t.callsign})`),
  ],
);

/**
 * The backup copy of the FCC's active amateur licences (TR-13.3), replaced
 * by the weekly import. Left out of backups; it can be rebuilt.
 */
export const fccLicences = pgTable('fcc_licences', {
  callsign: text().primaryKey(),
  status: text().notNull(),
  expiresOn: date({ mode: 'string' }),
  firstName: text(),
  lastName: text(),
  /** The licensee's name as one line, for entities without first and last names. */
  entityName: text(),
  importedAt: timestamptz().notNull().defaultNow(),
});

export type InvitationRequest = typeof invitationRequests.$inferSelect;

/**
 * Every use of the request form, by a hash of the address, for the daily
 * limit per address (FR-18.11) whatever the form then sends. Kept a day.
 */
export const requestFormUses = pgTable(
  'request_form_uses',
  {
    id: id(),
    emailHash: text().notNull(),
    createdAt: timestamptz().notNull().defaultNow(),
  },
  (t) => [index('request_form_uses_email_hash').on(t.emailHash, t.createdAt)],
);
