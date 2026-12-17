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
  ],
);

export type AuditRow = typeof auditLog.$inferSelect;
