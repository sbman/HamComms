import { sql } from 'drizzle-orm';
import { check, integer, pgTable, primaryKey, text, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { id, timestamptz } from '../columns.ts';
import { users } from './auth.ts';
import { events } from './events.ts';

/** Published texts members accept. Phase 20 adds the terms of use and privacy policy. */
export const AGREEMENT_KINDS = ['event_admin'] as const;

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
    check('agreements_kind', sql`${t.kind} IN ('event_admin')`),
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
