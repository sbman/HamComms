import { z } from 'zod';
import { isValidTimeZone } from './time.ts';

// ---- Archive (FR-15) ----

export const ARCHIVE_TYPES = ['events', 'users', 'reports'] as const;
export type ArchiveType = (typeof ARCHIVE_TYPES)[number];

/** Archive or unarchive one or more records (FR-15.1, FR-15.7). */
export const archiveChangeSchema = z.object({
  type: z.enum(ARCHIVE_TYPES),
  ids: z.array(z.uuid()).min(1, { error: 'Choose at least one.' }).max(200),
  archived: z.boolean(),
});

export const archiveQuerySchema = z.object({
  type: z.enum(ARCHIVE_TYPES),
  q: z.string().trim().max(200).optional(),
  from: z.iso.date().optional(),
  until: z.iso.date().optional(),
  page: z.coerce.number().int().min(1).default(1),
});

/** An archived record, as the archive view lists it (FR-15.4). */
export interface ArchivedRecord {
  id: string;
  type: ArchiveType;
  title: string;
  detail: string;
  /** The event date, or for people their last sign-in date (YYYY-MM-DD). */
  date: string | null;
  archivedAt: string;
}

export interface ArchiveList {
  records: ArchivedRecord[];
  total: number;
  page: number;
  pageSize: number;
}

export const ARCHIVE_PAGE_SIZE = 25;

// ---- Audit log (FR-16.3) ----

export const AUDIT_ENTITY_LABELS = {
  event: 'Event',
  station: 'Station',
  assignment: 'Assignment',
  invitation: 'Invitation',
  user: 'Account',
  report: 'Report',
  settings: 'Settings',
  history: 'History entry',
  agreement: 'Agreement',
  group: 'Group',
  'club-application': 'Club application',
  'invitation-request': 'Invitation request',
  'member-report': 'Report to Administrators',
  helper: 'Helper',
} as const;
export type AuditEntityType = keyof typeof AUDIT_ENTITY_LABELS;

export const AUDIT_ACTION_LABELS = {
  create: 'Created',
  update: 'Changed',
  delete: 'Deleted',
  archive: 'Archived',
  unarchive: 'Unarchived',
  transfer: 'Transferred',
  suspend: 'Suspended',
  unsuspend: 'Suspension lifted',
  accept: 'Accepted',
  remove: 'Removed',
  close: 'Closed',
  report: 'Reported',
} as const;
export type AuditActionType = keyof typeof AUDIT_ACTION_LABELS;

export const auditQuerySchema = z.object({
  entityType: z
    .enum(Object.keys(AUDIT_ENTITY_LABELS) as [AuditEntityType, ...AuditEntityType[]])
    .optional(),
  action: z
    .enum(Object.keys(AUDIT_ACTION_LABELS) as [AuditActionType, ...AuditActionType[]])
    .optional(),
  entityId: z.uuid().optional(),
  /** FR-16.4: entries about one event. */
  eventId: z.uuid().optional(),
  from: z.iso.date().optional(),
  until: z.iso.date().optional(),
  page: z.coerce.number().int().min(1).default(1),
});
export const AUDIT_PAGE_SIZE = 50;

export interface AuditEntryView {
  id: string;
  at: string;
  actor: string;
  action: AuditActionType;
  entityType: AuditEntityType;
  entityId: string | null;
  label: string;
  changes: Record<string, unknown>;
}

// ---- Organization settings (NFR-3.5) ----

/** Where donations may go (FR-20.7): PayPal's own pages only. */
const PAYPAL_HOSTS = new Set(['paypal.com', 'www.paypal.com', 'paypal.me', 'www.paypal.me']);

export const settingsSchema = z.object({
  organizationName: z
    .string()
    .trim()
    .min(1, { error: 'Enter the organization’s name.' })
    .max(120, { error: 'Use at most 120 characters.' }),
  defaultTimeZone: z.string().refine(isValidTimeZone, { error: 'Choose a time zone.' }),
  tshirtSizes: z
    .array(z.string().trim().min(1).max(10))
    .min(1, { error: 'List at least one size.' })
    .max(20, { error: 'List at most 20 sizes.' })
    .refine((sizes) => new Set(sizes).size === sizes.length, { error: 'List each size once.' }),
  invitationExpiryDays: z.coerce
    .number({ error: 'Enter a number of days.' })
    .int()
    .min(1, { error: 'At least 1 day.' })
    .max(90, { error: 'At most 90 days.' }),
  sessionInactivityMinutes: z.coerce
    .number({ error: 'Enter a number of minutes.' })
    .int()
    .min(5, { error: 'At least 5 minutes.' })
    .max(1440, { error: 'At most 1,440 minutes (a day).' }),
  reportEditDays: z.coerce
    .number({ error: 'Enter a number of days.' })
    .int()
    .min(1, { error: 'At least 1 day.' })
    .max(365, { error: 'At most 365 days.' }),
  /** FR-4.20: event invitations to people without an account, per event manager per week. */
  eventInvitationsPerWeek: z.coerce
    .number({ error: 'Enter a number.' })
    .int()
    .min(0, { error: 'At least 0.' })
    .max(1000, { error: 'At most 1,000.' }),
  /** FR-3.12, FR-4.20: an account's age, in days, before it can invite new people. */
  inviteMinAccountDays: z.coerce
    .number({ error: 'Enter a number of days.' })
    .int()
    .min(0, { error: 'At least 0.' })
    .max(365, { error: 'At most 365 days.' }),
  /** FR-3.12: invitations each member may send a week. */
  memberInvitationsPerWeek: z.coerce
    .number({ error: 'Enter a number.' })
    .int()
    .min(0, { error: 'At least 0.' })
    .max(1000, { error: 'At most 1,000.' }),
  /** FR-18.10: approve U.S. requests whose licence matches, without anyone acting. */
  licenceCheckEnabled: z.boolean(),
  /** FR-18.7: days a voucher has to answer. */
  voucherResponseDays: z.coerce
    .number({ error: 'Enter a number of days.' })
    .int()
    .min(1, { error: 'At least 1 day.' })
    .max(60, { error: 'At most 60 days.' }),
  /** FR-18.8: days before a declined requester may ask again. */
  requestRetryDays: z.coerce
    .number({ error: 'Enter a number of days.' })
    .int()
    .min(0, { error: 'At least 0.' })
    .max(365, { error: 'At most 365 days.' }),
  /** FR-18.9: days a decided request's details are kept. */
  requestRetentionDays: z.coerce
    .number({ error: 'Enter a number of days.' })
    .int()
    .min(7, { error: 'At least 7 days.' })
    .max(3650, { error: 'At most 3,650 days.' }),
  /** FR-15.9: the data retention policy. */
  archiveAfterMonths: z.coerce
    .number({ error: 'Enter a number of months.' })
    .int()
    .min(1, { error: 'At least 1.' })
    .max(120, { error: 'At most 120 months.' }),
  removeAfterYears: z.coerce
    .number({ error: 'Enter a number of years.' })
    .int()
    .min(1, { error: 'At least 1.' })
    .max(50, { error: 'At most 50 years.' }),
  dormantAfterYears: z.coerce
    .number({ error: 'Enter a number of years.' })
    .int()
    .min(1, { error: 'At least 1.' })
    .max(50, { error: 'At most 50 years.' }),
  auditKeepYears: z.coerce
    .number({ error: 'Enter a number of years.' })
    .int()
    .min(1, { error: 'At least 1.' })
    .max(50, { error: 'At most 50 years.' }),
  /** FR-15.13, FR-15.15: days between a notice and removal or closing. */
  retentionNoticeDays: z.coerce
    .number({ error: 'Enter a number of days.' })
    .int()
    .min(7, { error: 'At least 7.' })
    .max(365, { error: 'At most 365 days.' }),
  /** FR-16.6: the hosting plans' limits, for the Usage page. */
  limitDatabaseGb: z.coerce
    .number({ error: 'Enter a number of GB.' })
    .int({ error: 'Use a whole number.' })
    .min(1, { error: 'At least 1 GB.' })
    .max(100_000, { error: 'At most 100,000 GB.' })
    .default(15),
  limitStorageGb: z.coerce
    .number({ error: 'Enter a number of GB.' })
    .int({ error: 'Use a whole number.' })
    .min(1, { error: 'At least 1 GB.' })
    .max(100_000, { error: 'At most 100,000 GB.' })
    .default(10),
  /** Empty when the email provider sets no monthly limit. */
  limitEmailsPerMonth: z
    .union([z.literal(''), z.null(), z.coerce.number()])
    .transform((v) => (v === '' || v === null ? null : v))
    .pipe(
      z
        .number({ error: 'Enter a number of emails, or leave it empty.' })
        .int({ error: 'Use a whole number.' })
        .min(1, { error: 'At least 1, or leave it empty.' })
        .max(100_000_000)
        .nullable(),
    )
    .default(null),
  limitClassAOps: z.coerce
    .number({ error: 'Enter a number of operations.' })
    .int({ error: 'Use a whole number.' })
    .min(1)
    .max(2_000_000_000)
    .default(1_000_000),
  limitClassBOps: z.coerce
    .number({ error: 'Enter a number of operations.' })
    .int({ error: 'Use a whole number.' })
    .min(1)
    .max(2_000_000_000)
    .default(10_000_000),
  usageWarnPercent: z.coerce
    .number({ error: 'Enter a percentage.' })
    .int({ error: 'Use a whole number.' })
    .min(50, { error: 'At least 50%.' })
    .max(99, { error: 'At most 99%.' })
    .default(80),
  /** FR-20.7: a PayPal donation page (paypal.com or paypal.me), or none. */
  donationUrl: z
    .string()
    .trim()
    .max(300, { error: 'Use at most 300 characters.' })
    .transform((v) => (v === '' ? null : v))
    .pipe(
      z
        .url({ protocol: /^https$/, error: 'Enter the PayPal address, starting with https://' })
        .refine((v) => PAYPAL_HOSTS.has(new URL(v).hostname), {
          error: 'Use a PayPal address (paypal.com or paypal.me).',
        })
        .nullable(),
    )
    .nullable()
    .default(null),
});

export interface OrganizationSettingsView extends z.output<typeof settingsSchema> {
  hasLogo: boolean;
  /** The running version of HamComms. */
  version: string;
}

/** What anyone, signed in or not, may know about the organization. */
export interface Branding {
  organizationName: string;
  hasLogo: boolean;
  /** FR-20.7: where to donate, if set. */
  donationUrl: string | null;
  /** AGPL-3.0 §13: where the running version's source code is published. */
  sourceUrl: string;
  /** TR-13.13: where maps come from (the PMTiles file and the fonts' and sprites' folder); null when maps are off. */
  map: { tilesUrl: string; assetsUrl: string } | null;
}
