import { regionLabel } from '@hamcomms/shared';
import { and, asc, eq, inArray, isNotNull, isNull, or, sql } from 'drizzle-orm';
import type { Config } from '../../config.ts';
import type { Database } from '../../db/client.ts';
import {
  assignments,
  eventTypes,
  events,
  files,
  historyEntries,
  reports,
  stations,
  users,
  type Event,
  type User,
} from '../../db/schema/index.ts';
import type { EmailMessage } from '../../email/mailer.ts';
import {
  closureNoticeEmail,
  removalNoticeEmail,
  retentionSummaryEmail,
} from '../../email/templates/privacy-emails.ts';
import { recordAudit } from '../../lib/audit.ts';
import { conflict } from '../../lib/errors.ts';
import { eventAdministrators } from '../events/events.service.ts';
import type { UsageReport } from '@hamcomms/shared';
import { usageSummaryLines } from '../usage/usage.service.ts';
import { administratorEmails } from '../groups/groups.service.ts';
import { getSettings } from '../settings/settings.repository.ts';
import { closeAccount, closingBlocked } from './accounts.service.ts';

export interface RetentionDeps {
  db: Database;
  config: Config;
  sendEmail: (message: EmailMessage) => Promise<unknown>;
  /** TR-4.15: deletes stored files through the job queue (at once in tests). */
  deleteStoredFiles: (keys: string[]) => Promise<unknown>;
}

type Who = { userId: string; fullName: string; callsign: string | null };

const today = sql`(now() AT TIME ZONE 'UTC')::date`;
const DAY = 86_400_000;

/** Events due for archiving (FR-15.9): completed or cancelled, ended long enough ago. */
async function dueForArchiving(db: Database, months: number) {
  return db
    .select()
    .from(events)
    .where(
      and(
        isNull(events.archivedAt),
        inArray(events.status, ['completed', 'cancelled']),
        sql`${events.endDate} < ${today} - make_interval(months => ${months})`,
      ),
    )
    .orderBy(asc(events.endDate));
}

/** Archived events due for removal (FR-15.9), exempt ones apart (FR-15.14). */
async function dueForRemoval(db: Database, years: number) {
  return db
    .select()
    .from(events)
    .where(
      and(
        isNotNull(events.archivedAt),
        sql`${events.endDate} < ${today} - make_interval(years => ${years})`,
      ),
    )
    .orderBy(asc(events.endDate));
}

/** Accounts not signed in to for long enough (FR-15.9); never-used ones count from creation. */
async function dueForClosing(db: Database, years: number) {
  return db
    .select()
    .from(users)
    .where(
      and(
        isNull(users.closedAt),
        sql`coalesce(${users.lastLoginAt}, ${users.createdAt}) < now() - make_interval(years => ${years})`,
      ),
    )
    .orderBy(asc(users.lastLoginAt));
}

/** When an event may be removed: notice days after its notice, or at once with nobody to tell. */
async function removableFrom(db: Database, event: Event, noticeDays: number) {
  if ((await eventAdministrators(db, event)).length === 0) return new Date(0);
  return event.removalNoticeSentAt
    ? new Date(event.removalNoticeSentAt.getTime() + noticeDays * DAY)
    : null;
}

/** FR-15.15: closable once warned at least notice days ago without signing in since. */
function closableFrom(user: User, noticeDays: number) {
  return user.closureNoticeSentAt
    ? new Date(user.closureNoticeSentAt.getTime() + noticeDays * DAY)
    : null;
}

/** FR-15.10: the retention view. */
export async function retentionView(db: Database) {
  const s = await getSettings(db);
  const typeNames = new Map(
    (await db.select({ id: eventTypes.id, name: eventTypes.name }).from(eventTypes)).map((t) => [
      t.id,
      t.name,
    ]),
  );
  const eventRow = (e: Event) => ({
    id: e.id,
    name: e.name,
    eventTypeName: typeNames.get(e.eventTypeId) ?? '',
    startDate: e.startDate,
    endDate: e.endDate,
    status: e.status,
  });
  const removal = await dueForRemoval(db, s.removeAfterYears);
  const toRemove = [];
  for (const e of removal.filter((e) => !e.removalExemptReason)) {
    const from = await removableFrom(db, e, s.retentionNoticeDays);
    toRemove.push({
      ...eventRow(e),
      noticeSentAt: e.removalNoticeSentAt?.toISOString() ?? null,
      removableFrom: from?.toISOString() ?? null,
      removable: from !== null && from.getTime() <= Date.now(),
    });
  }
  const exempt = (await db.select().from(events).where(isNotNull(events.removalExemptReason))).map(
    (e) => ({
      ...eventRow(e),
      reason: e.removalExemptReason!,
      exemptAt: e.removalExemptAt?.toISOString() ?? null,
    }),
  );
  const toClose = [];
  for (const u of await dueForClosing(db, s.dormantAfterYears)) {
    const from = closableFrom(u, s.retentionNoticeDays);
    toClose.push({
      id: u.id,
      fullName: u.fullName,
      callsign: u.callsign,
      lastLoginAt: u.lastLoginAt?.toISOString() ?? null,
      noticeSentAt: u.closureNoticeSentAt?.toISOString() ?? null,
      closableFrom: from?.toISOString() ?? null,
      blocked: await closingBlocked(db, u),
      closable: from !== null && from.getTime() <= Date.now(),
    });
  }
  return {
    policy: {
      archiveAfterMonths: s.archiveAfterMonths,
      removeAfterYears: s.removeAfterYears,
      dormantAfterYears: s.dormantAfterYears,
      auditKeepYears: s.auditKeepYears,
      noticeDays: s.retentionNoticeDays,
    },
    toArchive: (await dueForArchiving(db, s.archiveAfterMonths)).map(eventRow),
    toRemove,
    exempt,
    toClose,
  };
}

/** FR-15.11: archives the given events, if they are due. Returns how many. */
export async function archiveDueEvents(db: Database, ids: string[], by: Who) {
  const s = await getSettings(db);
  const due = new Set((await dueForArchiving(db, s.archiveAfterMonths)).map((e) => e.id));
  const chosen = ids.filter((id) => due.has(id));
  if (chosen.length === 0) return 0;
  return db.transaction(async (tx) => {
    const rows = await tx
      .update(events)
      .set({ archivedAt: new Date() })
      .where(and(inArray(events.id, chosen), isNull(events.archivedAt)))
      .returning({ id: events.id, name: events.name });
    await recordAudit(
      tx,
      by,
      rows.map((r) => ({
        action: 'archive' as const,
        entityType: 'event' as const,
        entityId: r.id,
        label: r.name,
        changes: { reason: 'retention policy' },
      })),
    );
    return rows.length;
  });
}

/**
 * FR-15.12, TR-4.15: permanently removes an archived event that is due.
 * Each worked assignment first becomes a history entry (event name, type,
 * date, region and station), then the event and everything belonging to it
 * is deleted in one transaction; stored files go afterwards through the job
 * queue. The audit entry has the event's name and counts only (FR-15.16).
 */
export async function removeEvent(deps: RetentionDeps, event: Event, by: Who) {
  const { db } = deps;
  const [type] = await db
    .select({ name: eventTypes.name })
    .from(eventTypes)
    .where(eq(eventTypes.id, event.eventTypeId));
  const region = regionLabel(event) || null;
  const keys = await db.transaction(async (tx) => {
    const worked = await tx
      .select({
        userId: assignments.userId,
        attendance: assignments.attendance,
        number: stations.number,
        station: stations.name,
      })
      .from(assignments)
      .innerJoin(stations, eq(stations.id, assignments.stationId))
      .where(eq(assignments.eventId, event.id));
    // Helpers who aren't on HamComms have no account to keep history on (FR-11.13).
    const kept =
      event.status === 'completed'
        ? worked.filter(
            (w): w is typeof w & { userId: string } =>
              w.userId !== null && w.attendance !== 'no_show',
          )
        : [];
    if (kept.length)
      await tx.insert(historyEntries).values(
        kept.map((w) => ({
          userId: w.userId,
          eventName: event.name,
          eventDate: event.startDate,
          stationName: `${String(w.number).padStart(2, '0')} ${w.station}`,
          eventTypeName: type?.name ?? 'Event',
          region,
        })),
      );
    const stored = await tx
      .select({ key: files.storageKey })
      .from(files)
      .leftJoin(reports, eq(reports.id, files.reportId))
      .where(or(eq(files.eventId, event.id), eq(reports.eventId, event.id)));
    const [counts] = await tx
      .select({
        stations: sql<number>`(SELECT count(*)::int FROM ${stations} WHERE ${stations.eventId} = ${event.id})`,
        reports: sql<number>`(SELECT count(*)::int FROM ${reports} WHERE ${reports.eventId} = ${event.id})`,
      })
      .from(events)
      .where(eq(events.id, event.id));
    // Everything else belongs to the event and goes with it (ON DELETE CASCADE).
    await tx.delete(events).where(eq(events.id, event.id));
    await recordAudit(tx, by, {
      action: 'remove',
      entityType: 'event',
      entityId: event.id,
      label: event.name,
      changes: {
        stations: counts?.stations ?? 0,
        assignments: worked.length,
        historyEntries: kept.length,
        reports: counts?.reports ?? 0,
        files: stored.length,
      },
    });
    return stored.map((f) => f.key);
  });
  if (keys.length) await deps.deleteStoredFiles(keys);
}

/** FR-15.11: removes the chosen events that are due and past their notice. */
export async function removeDueEvents(deps: RetentionDeps, ids: string[], by: Who) {
  const { db } = deps;
  const s = await getSettings(db);
  const due = await dueForRemoval(db, s.removeAfterYears);
  let removed = 0;
  for (const event of due.filter((e) => ids.includes(e.id) && !e.removalExemptReason)) {
    const from = await removableFrom(db, event, s.retentionNoticeDays);
    if (!from || from.getTime() > Date.now()) continue;
    await removeEvent(deps, event, by);
    removed++;
  }
  return removed;
}

/** FR-15.15: closes the chosen dormant accounts that were warned and haven't signed in since. */
export async function closeDormantAccounts(deps: RetentionDeps, ids: string[], by: Who) {
  const { db } = deps;
  const s = await getSettings(db);
  let closed = 0;
  for (const user of await dueForClosing(db, s.dormantAfterYears)) {
    if (!ids.includes(user.id) || user.id === by.userId) continue;
    const from = closableFrom(user, s.retentionNoticeDays);
    if (!from || from.getTime() > Date.now()) continue;
    if (await closingBlocked(db, user)) continue;
    await closeAccount(deps, user, by);
    closed++;
  }
  return closed;
}

/** FR-15.14: keep an archived event for reference, or lift that. */
export async function setExemption(db: Database, eventId: string, reason: string | null, by: Who) {
  const [event] = await db.select().from(events).where(eq(events.id, eventId));
  if (!event) return null;
  if (reason && !event.archivedAt)
    throw conflict('Only archived events can be exempted from removal.');
  await db
    .update(events)
    .set({ removalExemptReason: reason, removalExemptAt: reason ? new Date() : null })
    .where(eq(events.id, eventId));
  await recordAudit(db, by, {
    action: 'update',
    entityType: 'event',
    entityId: eventId,
    label: event.name,
    changes: { removalExempt: reason ?? false },
  });
  return event;
}

/**
 * FR-15.13, FR-15.15: notices for what is newly due, once each: Event
 * Administrators of events due for removal, and members whose accounts are
 * due for closing. Sending a notice removes nothing.
 */
export async function sendRetentionNotices(deps: RetentionDeps) {
  const { db, config, sendEmail } = deps;
  const s = await getSettings(db);
  let sent = 0;
  for (const event of await dueForRemoval(db, s.removeAfterYears)) {
    if (event.removalNoticeSentAt || event.removalExemptReason) continue;
    for (const admin of await eventAdministrators(db, event))
      await sendEmail({
        to: admin.email,
        ...removalNoticeEmail({
          eventName: event.name,
          days: s.retentionNoticeDays,
          exportUrl: new URL(`/events/${event.id}`, config.APP_URL).toString(),
        }),
      });
    await db.update(events).set({ removalNoticeSentAt: new Date() }).where(eq(events.id, event.id));
    sent++;
  }
  for (const user of await dueForClosing(db, s.dormantAfterYears)) {
    if (user.closureNoticeSentAt) continue;
    await sendEmail({
      to: user.email,
      ...closureNoticeEmail({
        years: s.dormantAfterYears,
        days: s.retentionNoticeDays,
        signInUrl: new URL('/login', config.APP_URL).toString(),
      }),
    });
    await db.update(users).set({ closureNoticeSentAt: new Date() }).where(eq(users.id, user.id));
    sent++;
  }
  return sent;
}

/** FR-15.10: the monthly summary for Administrators, when anything is due. */
export async function sendRetentionSummary(
  deps: RetentionDeps,
  /** FR-16.6: the usage figures to include, when known. */
  usage?: UsageReport,
) {
  const view = await retentionView(deps.db);
  const counts = {
    toArchive: view.toArchive.length,
    toRemove: view.toRemove.length,
    toClose: view.toClose.length,
  };
  const usageWarning = usage?.figures.some((f) => f.warning) ?? false;
  if (counts.toArchive + counts.toRemove + counts.toClose === 0 && !usageWarning) return false;
  for (const to of await administratorEmails(deps.db))
    await deps.sendEmail({
      to,
      ...retentionSummaryEmail({
        ...counts,
        url: new URL('/admin/retention', deps.config.APP_URL).toString(),
        ...(usage ? { usage: usageSummaryLines(usage) } : {}),
      }),
    });
  return true;
}
