import { index, jsonb, pgTable, text, uuid } from 'drizzle-orm/pg-core';
import { id, timestamptz } from '../columns.ts';
import { users } from './auth.ts';

export const AUDIT_ACTIONS = [
  'create',
  'update',
  'delete',
  'archive',
  'unarchive',
  'transfer',
  'suspend',
  'unsuspend',
  'accept',
  /** FR-15.12: an event removed under the retention policy. */
  'remove',
  /** FR-21.4, FR-15.15: an account closed. */
  'close',
  /** FR-21.5: a member's report to the Administrators. */
  'report',
] as const;

/**
 * Who did what, when (FR-16.3, TR-4.10). Append-only: the application's
 * database role may insert and read but not update or delete
 * (`grantAppPrivileges` in migrate.ts). `actorLabel` keeps the actor's name
 * as it was, so entries stay readable if the account changes.
 */
export const auditLog = pgTable(
  'audit_log',
  {
    id: id(),
    actorId: uuid().references(() => users.id, { onDelete: 'set null' }),
    actorLabel: text().notNull(),
    action: text({ enum: AUDIT_ACTIONS }).notNull(),
    entityType: text().notNull(),
    entityId: uuid(),
    /**
     * FR-16.4: the event or group the entry belongs to, so Event
     * Administrators see their own. No foreign keys: entries outlive the
     * records they describe.
     */
    eventId: uuid(),
    groupId: uuid(),
    /** A short description of what happened, e.g. the event name. */
    label: text().notNull(),
    /** What changed: { field: [before, after] } for updates, or other details. */
    changes: jsonb().$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamptz().notNull().defaultNow(),
  },
  (t) => [
    index('audit_log_created_at').on(t.createdAt),
    index('audit_log_entity').on(t.entityType, t.entityId),
    index('audit_log_actor_id').on(t.actorId),
    index('audit_log_event_id').on(t.eventId),
    index('audit_log_group_id').on(t.groupId),
  ],
);

export type AuditRow = typeof auditLog.$inferSelect;
