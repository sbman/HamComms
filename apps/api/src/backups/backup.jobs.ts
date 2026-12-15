import { and, eq, isNull } from 'drizzle-orm';
import type { FastifyBaseLogger } from 'fastify';
import type { Config } from '../config.ts';
import type { Database } from '../db/client.ts';
import { users } from '../db/schema/index.ts';
import { enqueueEmail } from '../email/email.jobs.ts';
import { backupFailedEmail } from '../email/templates/backup-emails.ts';
import { QUEUES, type Queue } from '../jobs/queue.ts';
import type { ErrorReporter } from '../lib/error-tracking.ts';
import type { FileStorage } from '../storage/storage.ts';
import { pgDump, runBackup, type Dump } from './backup.ts';
import type { BackupStore } from './store.ts';

interface BackupJobDeps {
  queue: Queue;
  config: Config;
  db: Database;
  storage: FileStorage;
  store: BackupStore;
  log: Pick<FastifyBaseLogger, 'info' | 'error'>;
  reporter?: ErrorReporter;
  /** Overrides how the database is dumped (tests). */
  dump?: () => Dump;
}

/** The connection used for dumps: the owner's, which can read every table. */
export const dumpUrl = (config: Config) => config.MIGRATION_DATABASE_URL ?? config.DATABASE_URL;

/** Emails every active Administrator. */
async function tellAdministrators(deps: BackupJobDeps, error: string): Promise<void> {
  const admins = await deps.db
    .select({ email: users.email })
    .from(users)
    .where(and(eq(users.isAdmin, true), isNull(users.deactivatedAt), isNull(users.archivedAt)));
  const message = backupFailedEmail({ appUrl: deps.config.APP_URL, error });
  for (const { email } of admins) await enqueueEmail(deps.queue, { to: email, ...message });
}

/**
 * Schedules the daily backup (TR-11.7) on the job queue and runs it. Only one
 * instance runs each job, however many servers there are. When the last retry
 * fails, every Administrator is emailed.
 */
export async function startBackups(deps: BackupJobDeps): Promise<void> {
  const { queue, config, log } = deps;
  await queue.schedule(QUEUES.backup, config.BACKUP_SCHEDULE, null, { tz: 'UTC' });
  await queue.work(QUEUES.backup, { includeMetadata: true }, async (jobs) => {
    for (const job of jobs) {
      try {
        const result = await runBackup({
          db: deps.db,
          storage: deps.storage,
          store: deps.store,
          dump: deps.dump ?? (() => pgDump(dumpUrl(config))),
          keepDaily: config.BACKUP_KEEP_DAILY,
          keepMonthly: config.BACKUP_KEEP_MONTHLY,
          log: (message) => log.info(message),
        });
        log.info({ backup: result }, 'Backup finished');
      } catch (err) {
        log.error({ err, attempt: job.retryCount + 1 }, 'Backup failed');
        deps.reporter?.capture(err, { tags: { job: QUEUES.backup } });
        if (job.retryCount >= job.retryLimit) {
          await tellAdministrators(deps, err instanceof Error ? err.message : String(err));
        }
        throw err;
      }
    }
  });
}

/** Turns the schedule off when backups are switched off. */
export async function stopBackupSchedule(queue: Queue): Promise<void> {
  await queue.unschedule(QUEUES.backup);
}
