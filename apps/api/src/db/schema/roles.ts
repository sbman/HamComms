import { sql } from 'drizzle-orm';
import {
  check,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { id, timestamptz } from '../columns.ts';
import { invitations, users } from './auth.ts';
import { events } from './events.ts';

/** Published texts members accept. Phase 20 adds the terms of use and privacy policy. */
export const AGREEMENT_KINDS = ['event_admin', 'terms', 'privacy'] as const;

/**
 * Versioned agreement texts (FR-1.15, NFR-3.5): the newest version of a kind
 * is the current one. Versions are never edited; a change is a new version.
 */
export const agreements = pgTable(
  'agreements',
  {
    id: id(),
    kind: text({ enum: AGREEMENT_KINDS }).notNull(),
    version: integer().notNull(),
    /** Sanitized rich-text HTML (TR-5.15). */
    body: text().notNull(),
    publishedAt: timestamptz().notNull().defaultNow(),
    /** Null for the version installed by the migrations. */
    publishedBy: uuid().references(() => users.id, { onDelete: 'set null' }),
  },
  (t) => [
    uniqueIndex('agreements_kind_version').on(t.kind, t.version),
    check('agreements_kind', sql`${t.kind} IN ('event_admin', 'terms', 'privacy')`),
    check('agreements_version', sql`${t.version} >= 1`),
  ],
);

/** Who accepted which agreement version, and when (FR-1.15). */
export const agreementAcceptances = pgTable(
  'agreement_acceptances',
  {
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    agreementId: uuid()
      .notNull()
      .references(() => agreements.id, { onDelete: 'cascade' }),
    acceptedAt: timestamptz().notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.agreementId] })],
);

/**
 * An offer to hand an event to another Event Administrator, waiting for them
 * to accept (FR-4.16). At most one open offer per event.
 */
export const eventTransfers = pgTable('event_transfers', {
  id: id(),
  eventId: uuid()
    .notNull()
    .unique()
    .references(() => events.id, { onDelete: 'cascade' }),
  toUserId: uuid()
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  offeredBy: uuid().references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamptz().notNull().defaultNow(),
});

export type Agreement = typeof agreements.$inferSelect;
export type EventTransfer = typeof eventTransfers.$inferSelect;

/**
 * Invitations to work an event (FR-4.20, FR-4.21): an existing member
 * (`userId`), or someone without an account (`invitationId`, an account
 * invitation; `userId` is filled in when they accept it). Invited operators
 * see the event whatever its visibility.
 */
export const eventInvitations = pgTable(
  'event_invitations',
  {
    id: id(),
    eventId: uuid()
      .notNull()
      .references(() => events.id, { onDelete: 'cascade' }),
    userId: uuid().references(() => users.id, { onDelete: 'cascade' }),
    invitationId: uuid().references(() => invitations.id, { onDelete: 'cascade' }),
    /** The address it was sent to, for the managers' list. */
    email: text().notNull(),
    invitedBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    declinedAt: timestamptz(),
    withdrawnAt: timestamptz(),
    createdAt: timestamptz().notNull().defaultNow(),
  },
  (t) => [
    index('event_invitations_user_id').on(t.userId),
    index('event_invitations_invited_by').on(t.invitedBy, t.createdAt),
    uniqueIndex('event_invitations_event_user')
      .on(t.eventId, t.userId)
      .where(sql`${t.userId} IS NOT NULL AND ${t.withdrawnAt} IS NULL`),
    check(
      'event_invitations_someone',
      sql`${t.userId} IS NOT NULL OR ${t.invitationId} IS NOT NULL`,
    ),
  ],
);

export type EventInvitation = typeof eventInvitations.$inferSelect;
