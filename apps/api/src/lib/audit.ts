import type { Actor } from '../auth/permissions.ts';
import type { Database } from '../db/client.ts';
import { auditLog, AUDIT_ACTIONS } from '../db/schema/index.ts';

type Db = Database | Parameters<Parameters<Database['transaction']>[0]>[0];

export type AuditAction = (typeof AUDIT_ACTIONS)[number];
export type AuditEntity =
  | 'event'
  | 'station'
  | 'assignment'
  | 'invitation'
  | 'user'
  | 'report'
  | 'settings'
  | 'history'
  | 'agreement'
  | 'group'
  | 'club-application'
  | 'invitation-request'
  | 'member-report'
  | 'helper';

export interface AuditEntry {
  action: AuditAction;
  entityType: AuditEntity;
  entityId: string | null;
  label: string;
  changes?: Record<string, unknown>;
  /** FR-16.4: the event or group it belongs to; taken from the entity for events and groups. */
  eventId?: string | null;
  groupId?: string | null;
}

/** Who to record: a person (usually the signed-in actor), or a named system process. */
type Who = Pick<Actor, 'userId' | 'fullName' | 'callsign'> | { system: string };

/** Records a key action in the append-only audit log (FR-16.3, TR-4.10). */
export async function recordAudit(db: Db, who: Who, entry: AuditEntry | AuditEntry[]) {
  const entries = Array.isArray(entry) ? entry : [entry];
  if (entries.length === 0) return;
  const actor =
    'system' in who
      ? { actorId: null, actorLabel: who.system }
      : {
          actorId: who.userId,
          actorLabel: who.callsign ? `${who.fullName} (${who.callsign})` : who.fullName,
        };
  await db.insert(auditLog).values(
    entries.map((e) => ({
      ...actor,
      ...e,
      changes: e.changes ?? {},
      eventId: e.eventId ?? (e.entityType === 'event' ? e.entityId : null),
      groupId: e.groupId ?? (e.entityType === 'group' ? e.entityId : null),
    })),
  );
}

const plain = (v: unknown) => (v instanceof Date ? v.toISOString() : v);

/**
 * The fields that differ between two versions of a record, as
 * { field: [before, after] }. Only the listed fields are compared, so secrets
 * such as password hashes never reach the log.
 */
export function diff<T extends object>(before: T, after: Partial<T>, fields: (keyof T)[]) {
  const changes: Record<string, unknown> = {};
  for (const field of fields) {
    if (!(field in after)) continue;
    const a = plain(before[field]);
    const b = plain(after[field]);
    if (JSON.stringify(a) !== JSON.stringify(b)) changes[String(field)] = [a, b];
  }
  return changes;
}
