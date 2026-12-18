import type { UsageReport } from '@hamcomms/shared';
import { isNotNull, lt, or, sql } from 'drizzle-orm';
import type { FastifyBaseLogger } from 'fastify';
import type { Database } from '../../db/client.ts';
import {
  emailChangeTokens,
  mfaChallenges,
  passwordResetTokens,
  sessions,
} from '../../db/schema/index.ts';
import { QUEUES, type Queue } from '../../jobs/queue.ts';
import type { FileStorage } from '../../storage/storage.ts';
import { getSettings } from '../settings/settings.repository.ts';
import {
  sendRetentionNotices,
  sendRetentionSummary,
  type RetentionDeps,
} from './retention.service.ts';

/**
 * FR-15.2: short-lived records expire on their own: ended sessions, used or
 * expired one-time links and two-step challenges. (Invitation requests are
 * tidied by their own job.)
 */
export async function expireShortLivedRecords(db: Database) {
  const { sessionInactivityMinutes } = await getSettings(db);
  await db
    .delete(sessions)
    .where(
      or(
        lt(sessions.expiresAt, sql`now()`),
        lt(sessions.lastSeenAt, sql`now() - make_interval(mins => ${sessionInactivityMinutes})`),
      ),
    );
  for (const table of [passwordResetTokens, emailChangeTokens])
    await db.delete(table).where(or(isNotNull(table.usedAt), lt(table.expiresAt, sql`now()`)));
  await db.delete(mfaChallenges).where(lt(mfaChallenges.expiresAt, sql`now()`));
}

/** TR-4.15: deletes stored files, retried by the queue until done. */
export async function deleteFiles(storage: FileStorage, keys: string[]) {
  for (const key of keys) await storage.delete(key);
}

/**
 * The retention policy's background work: notices of what is newly due
 * (daily), the Administrators' summary (monthly), file deletion after
 * removals, and expiring short-lived records (daily). None of it archives,
 * removes or closes anything (FR-15.2).
 */
export async function startRetentionJobs(
  queue: Queue,
  deps: RetentionDeps & {
    storage: FileStorage;
    /** FR-16.6: the usage figures for the monthly summary. */
    usage?: () => Promise<UsageReport>;
  },
  log: Pick<FastifyBaseLogger, 'info' | 'error'>,
) {
  await queue.schedule(QUEUES.retentionNotices, '30 5 * * *', null, { tz: 'UTC' });
  await queue.work(QUEUES.retentionNotices, async () => {
    const sent = await sendRetentionNotices(deps);
    if (sent) log.info({ sent }, 'Retention notices sent');
  });
  await queue.schedule(QUEUES.retentionSummary, '0 7 1 * *', null, { tz: 'UTC' });
  await queue.work(QUEUES.retentionSummary, async () => {
    const usage = await deps.usage?.().catch(() => undefined);
    await sendRetentionSummary(deps, usage);
  });
  await queue.work<{ keys: string[] }>(QUEUES.filesDelete, async (jobs) => {
    for (const job of jobs) await deleteFiles(deps.storage, job.data.keys);
  });
  await queue.schedule(QUEUES.expireRecords, '10 4 * * *', null, { tz: 'UTC' });
  await queue.work(QUEUES.expireRecords, async () => expireShortLivedRecords(deps.db));
}
