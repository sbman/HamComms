import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  check,
  doublePrecision,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  uniqueIndex,
  uuid,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core';
import { archivedAt, id, timestamps, timestamptz } from '../columns.ts';
import { events } from './events.ts';
import { groups } from './groups.ts';

/**
 * Accounts. Operators (including Event Administrators and Administrators,
 * FR-1.2) have a callsign and a profile; Event Organizers have neither (FR-1.8).
 */
export const users = pgTable(
  'users',
  {
    id: id(),
    /** Stored lower-case; unique regardless of case. */
    email: text().notNull(),
    passwordHash: text().notNull(),
    kind: text({ enum: ['operator', 'organizer'] }).notNull(),
    isAdmin: boolean().notNull().default(false),
    /**
     * FR-1.14: upgraded to Event Administrator. The rights apply only with
     * two-step sign-in and the current agreement accepted (TR-5.20).
     */
    isEventAdmin: boolean().notNull().default(false),
    /** FR-18.9: how the account was approved, and by whom (a voucher, inviter or Administrator). */
    approvalMethod: text({ enum: ['licence', 'voucher', 'invitation', 'admin'] }),
    approvedBy: uuid().references((): AnyPgColumn => users.id, { onDelete: 'set null' }),
    fullName: text().notNull(),
    callsign: text(),
    mobilePhone: text(),
    /** Opt-in sharing of phone and email with the event team (FR-7.8). */
    contactSharing: boolean().notNull().default(false),
    /** FR-7.8 (b): opt-in sharing of phone and email with the members of my groups. */
    groupContactSharing: boolean().notNull().default(false),
    // Operator profile (FR-7.1, FR-7.3, FR-7.4). Free text, so it works in any country.
    secondaryPhone: text(),
    mailingAddress: text(),
    tshirtSize: text(),
    licenseClass: text(),
    emergencyContactName: text(),
    emergencyContactPhone: text(),
    /**
     * FR-7.11, NFR-2.11: home location, used only to measure distances. The
     * point is rounded to two decimal places (about 1 km, TR-4.13) and never
     * shown to others; the region (county, first-level division, country) may
     * appear in the operator search (FR-8.5). The label is the member's own.
     */
    homeLabel: text(),
    homeLatitude: doublePrecision(),
    homeLongitude: doublePrecision(),
    homeCountryCode: text(),
    homeRegionName: text(),
    homeCounty: text(),
    /** FR-7.12: miles or kilometres; null until chosen (the browser's locale decides). */
    distanceUnit: text({ enum: ['mi', 'km'] }),
    /** FR-7.13: Event Administrators can find them in the operator search. Off by default. */
    operatorSearchOptIn: boolean().notNull().default(false),
    /** Theme choice, applied on every device the user signs in on (Style Guide §2.5). */
    themePreference: text({ enum: ['system', 'dark', 'light'] })
      .notNull()
      .default('system'),
    deactivatedAt: timestamptz(),
    /**
     * FR-21.4, FR-15.15: closed. The row stays, emptied, so history and
     * reports read "Former member".
     */
    closedAt: timestamptz(),
    /** FR-15.15: when the dormant-account notice was sent; cleared on sign-in. */
    closureNoticeSentAt: timestamptz(),
    /** FR-1.17: an Administrator removed the Event Administrator role; no self-upgrade until lifted. */
    eventAdminRevokedAt: timestamptz(),
    archivedAt: archivedAt(),
    failedLoginCount: integer().notNull().default(0),
    lockedUntil: timestamptz(),
    lastLoginAt: timestamptz(),
    passwordChangedAt: timestamptz().notNull().defaultNow(),
    // Two-step sign-in (FR-2.9, TR-5.8). Secrets are encrypted when MFA_SECRET_KEY is set.
    totpSecret: text(),
    /** A secret being set up, until the user confirms it with a code. */
    totpPendingSecret: text(),
    totpEnabledAt: timestamptz(),
    /** The last 30-second time step a code was accepted for, so a code can't be reused. */
    totpLastStep: integer(),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('users_email_unique').on(sql`lower(${t.email})`),
    uniqueIndex('users_callsign_unique').on(t.callsign),
    check('users_kind', sql`${t.kind} IN ('operator', 'organizer')`),
    // A closed account (FR-21.4) keeps its row, without a callsign.
    check(
      'users_operator_callsign',
      sql`${t.kind} = 'organizer' OR ${t.callsign} IS NOT NULL OR ${t.closedAt} IS NOT NULL`,
    ),
    check('users_callsign_upper', sql`${t.callsign} = upper(${t.callsign})`),
    check(
      'users_home_point',
      sql`(${t.homeLatitude} IS NULL) = (${t.homeLongitude} IS NULL)
        AND (${t.homeLatitude} IS NULL OR ${t.homeLatitude} BETWEEN -90 AND 90)
        AND (${t.homeLongitude} IS NULL OR ${t.homeLongitude} BETWEEN -180 AND 180)`,
    ),
    check('users_distance_unit', sql`${t.distanceUnit} IN ('mi', 'km')`),
    // TR-4.12: "within N km" of an event.
    index('users_home_earth')
      .using('gist', sql`ll_to_earth(${t.homeLatitude}, ${t.homeLongitude})`)
      .where(sql`${t.homeLatitude} IS NOT NULL`),
    check('users_admin_is_operator', sql`NOT ${t.isAdmin} OR ${t.kind} = 'operator'`),
    check('users_event_admin_is_operator', sql`NOT ${t.isEventAdmin} OR ${t.kind} = 'operator'`),
    check('users_theme', sql`${t.themePreference} IN ('system', 'dark', 'light')`),
  ],
);

/**
 * Server-side sessions (TR-5.1). The id is the SHA-256 hash of the cookie
 * value, so a database leak doesn't expose usable session tokens.
 */
export const sessions = pgTable(
  'sessions',
  {
    id: text().primaryKey(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** Echoed by the browser in a header on state-changing requests (TR-5.13). */
    csrfToken: text().notNull(),
    createdAt: timestamptz().notNull().defaultNow(),
    lastSeenAt: timestamptz().notNull().defaultNow(),
    /** Absolute lifetime limit (TR-5.2). */
    expiresAt: timestamptz().notNull(),
    ipAddress: text(),
    userAgent: text(),
    /** Role an Administrator is previewing in this session (FR-1.13), or null. */
    previewRole: text({ enum: ['operator', 'coordinator', 'organizer', 'eventadmin', 'admin'] }),
    previewData: text({ enum: ['live', 'sample'] }),
    /** The event for a live Coordinator or Organizer preview. */
    previewEventId: uuid(),
    /** A security key being added (FR-2.9): the WebAuthn challenge and when it lapses. */
    webauthnChallenge: text(),
    webauthnChallengeExpiresAt: timestamptz(),
  },
  (t) => [
    index('sessions_user_id').on(t.userId),
    check(
      'sessions_preview',
      sql`(${t.previewRole} IS NULL AND ${t.previewData} IS NULL AND ${t.previewEventId} IS NULL) OR (${t.previewRole} IN ('operator', 'coordinator', 'organizer', 'eventadmin', 'admin') AND ${t.previewData} IN ('live', 'sample'))`,
    ),
  ],
);

/** Per-event roles: Event Coordinator (FR-1.5) and Event Organizer (FR-1.8). */
export const eventRoles = pgTable(
  'event_roles',
  {
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    eventId: uuid()
      .notNull()
      .references(() => events.id, { onDelete: 'cascade' }),
    role: text({ enum: ['coordinator', 'organizer'] }).notNull(),
    createdAt: timestamptz().notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.eventId, t.role] }),
    index('event_roles_event_id').on(t.eventId),
    check('event_roles_role', sql`${t.role} IN ('coordinator', 'organizer')`),
  ],
);

/** Invitations (FR-3). The token is stored only as a hash (TR-5.6). */
export const invitations = pgTable(
  'invitations',
  {
    id: id(),
    email: text().notNull(),
    role: text({ enum: ['operator', 'organizer', 'administrator'] }).notNull(),
    tokenHash: text().notNull().unique(),
    /** Null when created by the first-Administrator command. */
    invitedBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    expiresAt: timestamptz().notNull(),
    acceptedAt: timestamptz(),
    acceptedUserId: uuid().references(() => users.id, { onDelete: 'set null' }),
    revokedAt: timestamptz(),
    /** FR-18.9: how the person was approved, copied to their account when they accept. */
    approvalMethod: text({ enum: ['licence', 'voucher', 'invitation', 'admin'] }),
    approvedBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    /** FR-3.13: a group the new member joins on accepting. */
    groupId: uuid().references((): AnyPgColumn => groups.id, { onDelete: 'set null' }),
    /** FR-16.2: the name and callsign from an import, offered when accepting. */
    fullName: text(),
    callsign: text(),
    ...timestamps,
  },
  (t) => [
    // At most one open invitation per address; resend it instead of inviting again.
    uniqueIndex('invitations_open_email_unique')
      .on(sql`lower(${t.email})`)
      .where(sql`${t.acceptedAt} IS NULL AND ${t.revokedAt} IS NULL`),
    check('invitations_role', sql`${t.role} IN ('operator', 'organizer', 'administrator')`),
  ],
);

/** Events an Event Organizer invitation links the new account to (FR-3.2). */
export const invitationEvents = pgTable(
  'invitation_events',
  {
    invitationId: uuid()
      .notNull()
      .references(() => invitations.id, { onDelete: 'cascade' }),
    eventId: uuid()
      .notNull()
      .references(() => events.id, { onDelete: 'cascade' }),
  },
  (t) => [primaryKey({ columns: [t.invitationId, t.eventId] })],
);

/** Single-use, time-limited password reset tokens, stored as hashes (FR-2.5, TR-5.6). */
export const passwordResetTokens = pgTable('password_reset_tokens', {
  id: id(),
  userId: uuid()
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  tokenHash: text().notNull().unique(),
  expiresAt: timestamptz().notNull(),
  usedAt: timestamptz(),
  createdAt: timestamptz().notNull().defaultNow(),
});

export type User = typeof users.$inferSelect;
export type Session = typeof sessions.$inferSelect;
export type Invitation = typeof invitations.$inferSelect;

/** One-time recovery codes for two-step sign-in (TR-5.8), stored as hashes. */
export const mfaRecoveryCodes = pgTable(
  'mfa_recovery_codes',
  {
    id: id(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    codeHash: text().notNull(),
    usedAt: timestamptz(),
    createdAt: timestamptz().notNull().defaultNow(),
  },
  (t) => [index('mfa_recovery_codes_user_id').on(t.userId)],
);

/**
 * A sign-in waiting for its second step (FR-2.9): the password was right and
 * the user must now enter a code. The id is the SHA-256 hash of the token.
 */
export const mfaChallenges = pgTable(
  'mfa_challenges',
  {
    id: text().primaryKey(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    attempts: integer().notNull().default(0),
    /** The WebAuthn challenge when the second step uses a security key; used once. */
    webauthnChallenge: text(),
    expiresAt: timestamptz().notNull(),
    createdAt: timestamptz().notNull().defaultNow(),
  },
  (t) => [index('mfa_challenges_user_id').on(t.userId)],
);

/**
 * Security keys (FR-2.9, TR-5.8): WebAuthn credentials such as a YubiKey,
 * used as the second step of signing in. Only the public key is stored.
 */
export const securityKeys = pgTable(
  'security_keys',
  {
    id: id(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** The owner's name for it, e.g. "Blue YubiKey". */
    name: text().notNull(),
    /** The credential id, base64url. */
    credentialId: text().notNull().unique(),
    /** The COSE public key, base64url. */
    publicKey: text().notNull(),
    /** The key's signature counter; a lower or equal value later suggests a cloned key. */
    counter: bigint({ mode: 'number' }).notNull().default(0),
    transports: text().array(),
    createdAt: timestamptz().notNull().defaultNow(),
    lastUsedAt: timestamptz(),
  },
  (t) => [index('security_keys_user_id').on(t.userId)],
);

/**
 * Self-service sign-in email changes (FR-7.5): a one-time link sent to the
 * new address. The token is stored only as a hash (TR-5.6).
 */
export const emailChangeTokens = pgTable(
  'email_change_tokens',
  {
    id: id(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** The address when the change was asked for; the link stops working if it changes. */
    oldEmail: text().notNull(),
    newEmail: text().notNull(),
    tokenHash: text().notNull().unique(),
    expiresAt: timestamptz().notNull(),
    usedAt: timestamptz(),
    createdAt: timestamptz().notNull().defaultNow(),
  },
  (t) => [index('email_change_tokens_user_id').on(t.userId)],
);

export type SecurityKey = typeof securityKeys.$inferSelect;
