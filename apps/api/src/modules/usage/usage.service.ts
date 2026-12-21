import {
  estimateR2Cost,
  formatUsageAmount,
  R2_DEFAULT_PRICES,
  type R2Prices,
  type UsageFigure,
  type UsageReport,
} from '@hamcomms/shared';
import { and, count, isNull, sql } from 'drizzle-orm';
import type { BackupStore } from '../../backups/store.ts';
import type { Config } from '../../config.ts';
import type { Database, DbOrTx } from '../../db/client.ts';
import {
  emailMonthCounts,
  events,
  files,
  groups,
  usageWarnings,
  users,
} from '../../db/schema/index.ts';
import type { EmailMessage } from '../../email/mailer.ts';
import { usageWarningEmail } from '../../email/templates/usage-emails.ts';
import { administratorEmails } from '../groups/groups.service.ts';
import { getSettings } from '../settings/settings.repository.ts';
import { R2Unavailable, type R2Analytics, type R2Month } from './r2-analytics.ts';

export interface UsageDeps {
  db: Database;
  /** The backups' store, or null when backups are turned off. */
  backupStore: BackupStore | null;
  /** FR-16.7: Cloudflare's R2 figures, or null when not configured. */
  r2: R2Analytics | null;
  /** FR-16.8, TR-13.17: prices for the R2 cost estimate (default: Cloudflare's). */
  prices?: R2Prices;
  /** The map file's size in its bucket, for the estimate without Cloudflare's figures. */
  mapFileBytes?: (() => Promise<number | null>) | null;
}

const GB = 1024 ** 3;
/** Listings of storage, and Cloudflare's figures, are kept this long (TR-13.9, TR-13.10). */
const CACHE_MS = 60 * 60_000;

/** `YYYY-MM` of a moment, in UTC: the counters' month. */
export const monthKey = (now: Date) => now.toISOString().slice(0, 7);

type Cached<T> = { at: number; value: T };
let backupsCache: Cached<{ bytes: number; objects: number }> | undefined;
let r2Cache: Cached<R2Month | { unavailable: string }> | undefined;
let mapCache: Cached<number | null> | undefined;

/** Forget cached listings (tests, and after changing the stores). */
export function clearUsageCache() {
  backupsCache = undefined;
  r2Cache = undefined;
  mapCache = undefined;
}

async function cached<T>(
  slot: Cached<T> | undefined,
  now: number,
  load: () => Promise<T>,
): Promise<Cached<T>> {
  if (slot && now - slot.at < CACHE_MS) return slot;
  return { at: now, value: await load() };
}

/** TR-13.9: one more email sent this month. Called by the email worker after a send. */
export async function countEmailSent(db: DbOrTx, now = new Date()) {
  await db
    .insert(emailMonthCounts)
    .values({ month: monthKey(now), sent: 1 })
    .onConflictDoUpdate({
      target: emailMonthCounts.month,
      set: { sent: sql`${emailMonthCounts.sent} + 1` },
    });
}

function figure(base: Omit<UsageFigure, 'percent' | 'warning'>, warnPercent: number): UsageFigure {
  const percent = base.limit ? Math.floor((base.used / base.limit) * 100) : null;
  return { ...base, percent, warning: percent !== null && percent >= warnPercent };
}

/**
 * FR-16.5–FR-16.7: how much of the hosting plans HamComms uses, against the
 * limits in the settings. Everything but the storage listings and
 * Cloudflare's figures is measured live.
 */
export async function measureUsage(deps: UsageDeps, now = new Date()): Promise<UsageReport> {
  const { db } = deps;
  const settings = await getSettings(db);
  const warn = settings.usageWarnPercent;

  const sizes = await db.execute<{ database: string; uploads: string }>(sql`
    SELECT pg_database_size(current_database())::text AS database,
           (SELECT coalesce(sum(${files.sizeBytes}), 0) FROM ${files})::text AS uploads`);
  const databaseBytes = Number(sizes.rows[0]?.database ?? 0);
  const uploadBytes = Number(sizes.rows[0]?.uploads ?? 0);

  const store = deps.backupStore;
  backupsCache = store
    ? await cached(backupsCache, now.getTime(), async () => {
        const objects = [...(await store.list('db/')), ...(await store.list('files/'))];
        return { bytes: objects.reduce((n, o) => n + o.sizeBytes, 0), objects: objects.length };
      })
    : undefined;
  const backups = backupsCache?.value;

  const [emails] = await db
    .select({ sent: emailMonthCounts.sent })
    .from(emailMonthCounts)
    .where(sql`${emailMonthCounts.month} = ${monthKey(now)}`);

  const [members] = await db
    .select({ n: count() })
    .from(users)
    .where(and(isNull(users.closedAt), isNull(users.archivedAt)));
  const [eventCount] = await db
    .select({ n: count() })
    .from(events)
    .where(isNull(events.archivedAt));
  const [groupCount] = await db.select({ n: count() }).from(groups);

  const figures: UsageFigure[] = [
    figure(
      {
        key: 'database',
        label: 'Database',
        unit: 'bytes',
        used: databaseBytes,
        limit: settings.limitDatabaseGb * GB,
        note: 'The whole database as PostgreSQL measures it, indexes included.',
      },
      warn,
    ),
    figure(
      {
        key: 'storage',
        label: 'File storage (uploads and backups)',
        unit: 'bytes',
        used: uploadBytes + (backups?.bytes ?? 0),
        limit: settings.limitStorageGb * GB,
        note: backups
          ? `Uploads ${formatUsageAmount('bytes', uploadBytes)}; backups ${formatUsageAmount('bytes', backups.bytes)} in ${backups.objects} files.`
          : `Uploads ${formatUsageAmount('bytes', uploadBytes)}; backups are turned off on this server.`,
      },
      warn,
    ),
    figure(
      {
        key: 'emails',
        label: 'Emails sent this month',
        unit: 'count',
        used: emails?.sent ?? 0,
        limit: settings.limitEmailsPerMonth,
        ...(settings.limitEmailsPerMonth
          ? {}
          : { note: "No limit set: enter your email provider's monthly limit in Settings." }),
      },
      warn,
    ),
  ];

  let r2: UsageReport['r2'] = { configured: false, available: false };
  let cloudflare: R2Month | null = null;
  if (deps.r2) {
    const source = deps.r2;
    r2Cache = await cached(r2Cache, now.getTime(), async () => {
      try {
        return await source.month(now);
      } catch (err) {
        return { unavailable: err instanceof R2Unavailable ? err.message : String(err) };
      }
    });
    const value = r2Cache.value;
    if ('unavailable' in value) {
      r2 = { configured: true, available: false, note: value.unavailable };
      r2Cache = undefined; // try again next time
    } else {
      r2 = { configured: true, available: true };
      cloudflare = value;
      figures.push(
        figure(
          {
            key: 'r2Storage',
            label: 'R2 storage (Cloudflare)',
            unit: 'bytes',
            used: value.storageBytes,
            limit: settings.limitStorageGb * GB,
            note: `The most stored this month, all buckets, ${value.objectCount.toLocaleString('en-US')} objects.`,
          },
          warn,
        ),
        figure(
          {
            key: 'r2ClassA',
            label: 'R2 Class A operations this month',
            unit: 'count',
            used: value.classAOps,
            limit: settings.limitClassAOps,
            note: 'Writes and lists.',
          },
          warn,
        ),
        figure(
          {
            key: 'r2ClassB',
            label: 'R2 Class B operations this month',
            unit: 'count',
            used: value.classBOps,
            limit: settings.limitClassBOps,
            note: 'Reads.',
          },
          warn,
        ),
      );
    }
  }

  // FR-16.8: Cloudflare's figures when there are any; otherwise storage only,
  // from what the app measures itself, the map file included.
  const prices = deps.prices ?? R2_DEFAULT_PRICES;
  let r2Cost: UsageReport['r2Cost'];
  if (cloudflare) {
    r2Cost = estimateR2Cost(cloudflare, prices, 'cloudflare');
  } else {
    const size = deps.mapFileBytes;
    mapCache = size
      ? await cached(mapCache, now.getTime(), () => size().catch(() => null))
      : undefined;
    r2Cost = estimateR2Cost(
      {
        storageBytes: uploadBytes + (backups?.bytes ?? 0) + (mapCache?.value ?? 0),
        classAOps: null,
        classBOps: null,
      },
      prices,
      'measured',
    );
  }

  return {
    measuredAt: now.toISOString(),
    warnPercent: warn,
    r2Cost,
    figures,
    counts: {
      members: Number(members?.n ?? 0),
      events: Number(eventCount?.n ?? 0),
      groups: Number(groupCount?.n ?? 0),
    },
    r2,
  };
}

/**
 * FR-16.6: emails Administrators about each figure past the warning level,
 * once per figure per month. Returns how many warnings were sent.
 */
export async function sendUsageWarnings(
  deps: UsageDeps & { config: Config; sendEmail: (m: EmailMessage) => Promise<unknown> },
  now = new Date(),
): Promise<number> {
  const report = await measureUsage(deps, now);
  let sent = 0;
  for (const f of report.figures) {
    if (!f.warning || f.limit === null) continue;
    const [fresh] = await deps.db
      .insert(usageWarnings)
      .values({ figure: f.key, month: monthKey(now) })
      .onConflictDoNothing()
      .returning({ figure: usageWarnings.figure });
    if (!fresh) continue;
    const email = usageWarningEmail({
      label: f.label,
      used: formatUsageAmount(f.unit, f.used),
      limit: formatUsageAmount(f.unit, f.limit),
      percent: f.percent ?? 0,
      url: new URL('/admin/usage', deps.config.APP_URL).toString(),
    });
    for (const to of await administratorEmails(deps.db)) await deps.sendEmail({ to, ...email });
    sent += 1;
  }
  return sent;
}

/** The usage lines for the monthly summary email (FR-16.6). */
export const usageSummaryLines = (report: UsageReport) =>
  report.figures.map(
    (f) =>
      `${f.label}: ${formatUsageAmount(f.unit, f.used)}` +
      (f.limit === null
        ? ''
        : ` of ${formatUsageAmount(f.unit, f.limit)} (${f.percent}%)${f.warning ? ', past the warning level' : ''}`) +
      '.',
  );
