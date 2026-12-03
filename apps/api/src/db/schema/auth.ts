import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { archivedAt, id, timestamps, timestamptz } from '../columns.ts';
import { races } from './races.ts';

/**
 * Accounts. Operators (including Administrators, FR-1.2) have a callsign;
 * Race Organizers have no operator profile (FR-1.8). Phase 4 adds the rest
 * of the operator profile.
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
    fullName: text().notNull(),
    callsign: text(),
    mobilePhone: text(),
    /** Opt-in sharing of phone and email with the race team (FR-7.8). */
    contactSharing: boolean().notNull().default(false),
    // Operator profile (FR-7.1, FR-7.3, FR-7.4). Free text, so it works in any country.
    secondaryPhone: text(),
    mailingAddress: text(),
    tshirtSize: text(),
    licenseClass: text(),
    emergencyContactName: text(),
    emergencyContactPhone: text(),
    /** Theme choice, applied on every device the user signs in on (Style Guide §2.5). */
    themePreference: text({ enum: ['system', 'dark', 'light'] })
      .notNull()
      .default('system'),
    deactivatedAt: timestamptz(),
    archivedAt: archivedAt(),
    failedLoginCount: integer().notNull().default(0),
    lockedUntil: timestamptz(),
    lastLoginAt: timestamptz(),
    passwordChangedAt: timestamptz().notNull().defaultNow(),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('users_email_unique').on(sql`lower(${t.email})`),
    uniqueIndex('users_callsign_unique').on(t.callsign),
    check('users_kind', sql`${t.kind} IN ('operator', 'organizer')`),
    check('users_operator_callsign', sql`${t.kind} = 'organizer' OR ${t.callsign} IS NOT NULL`),
    check('users_callsign_upper', sql`${t.callsign} = upper(${t.callsign})`),
    check('users_admin_is_operator', sql`NOT ${t.isAdmin} OR ${t.kind} = 'operator'`),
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
  },
  (t) => [index('sessions_user_id').on(t.userId)],
);

/** Per-race roles: Race Coordinator (FR-1.5) and Race Organizer (FR-1.8). */
export const raceRoles = pgTable(
  'race_roles',
  {
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    raceId: uuid()
      .notNull()
      .references(() => races.id, { onDelete: 'cascade' }),
    role: text({ enum: ['coordinator', 'organizer'] }).notNull(),
    createdAt: timestamptz().notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.raceId, t.role] }),
    index('race_roles_race_id').on(t.raceId),
    check('race_roles_role', sql`${t.role} IN ('coordinator', 'organizer')`),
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

/** Races a Race Organizer invitation links the new account to (FR-3.2). */
export const invitationRaces = pgTable(
  'invitation_races',
  {
    invitationId: uuid()
      .notNull()
      .references(() => invitations.id, { onDelete: 'cascade' }),
    raceId: uuid()
      .notNull()
      .references(() => races.id, { onDelete: 'cascade' }),
  },
  (t) => [primaryKey({ columns: [t.invitationId, t.raceId] })],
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
