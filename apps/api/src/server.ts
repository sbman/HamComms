import { buildApp } from './app.ts';
import { startBackups, stopBackupSchedule } from './backups/backup.jobs.ts';
import { createBackupStore } from './backups/store.ts';
import { ConfigError, loadConfig, loadDotEnv, type Config } from './config.ts';
import { closeDb, createDb } from './db/client.ts';
import { SAMPLE_SCHEMA } from './db/sample-data.ts';
import { enqueueEmail, startEmailWorker } from './email/email.jobs.ts';
import {
  createLicenceSources,
  startRequestJobs,
} from './modules/invitation-requests/requests.jobs.ts';
import { createSmtpMailer } from './email/mailer.ts';
import { QUEUES, startQueue, stopQueue } from './jobs/queue.ts';
import { purgeAudit } from './lib/purge-audit.ts';
import { startRetentionJobs } from './modules/privacy/retention.jobs.ts';
import { createErrorReporter } from './lib/error-tracking.ts';
import { createLogger } from './lib/logger.ts';
import { createStorage } from './storage/storage.ts';

loadDotEnv();

let config: Config;
try {
  config = loadConfig();
} catch (err) {
  if (err instanceof ConfigError) {
    console.error(err.message);
    process.exit(1);
  }
  throw err;
}

const logger = createLogger(config);
// Error tracking (TR-11.13), when ERROR_TRACKING_DSN is set.
const reporter = createErrorReporter(config.ERROR_TRACKING_DSN, {
  environment: config.NODE_ENV,
  onFailure: (err) => logger.warn({ err }, 'Could not report an error to error tracking'),
});
process.on('uncaughtException', (err) => {
  logger.fatal({ err }, 'Uncaught exception');
  reporter.capture(err);
  void reporter.flush().finally(() => process.exit(1));
});
process.on('unhandledRejection', (reason) => {
  logger.error({ err: reason }, 'Unhandled promise rejection');
  reporter.capture(reason);
});
const db = createDb(config.DATABASE_URL);
// Role preview sample data (FR-1.13): same database, sample schema first.
const sampleDb = createDb(config.DATABASE_URL, { searchPath: [SAMPLE_SCHEMA, 'public'], max: 3 });
const queue = await startQueue(config.DATABASE_URL, {
  onError: (err) => logger.error({ err }, 'Job queue error'),
});
const storage = createStorage(config);
const app = await buildApp({
  config,
  db,
  sampleDb,
  logger,
  queue,
  storage,
  errorReporter: reporter,
});
await startEmailWorker(queue, createSmtpMailer(config), logger);
await startRequestJobs(
  queue,
  {
    db,
    config,
    sendEmail: (message) => enqueueEmail(queue, message),
    licenceSources: createLicenceSources(config, db),
  },
  logger,
);

// The retention policy's notices and summary, file deletion and expiring records (FR-15).
await startRetentionJobs(
  queue,
  {
    db,
    config,
    storage,
    sendEmail: (message) => enqueueEmail(queue, message),
    deleteStoredFiles: (keys) => queue.send(QUEUES.filesDelete, { keys }),
  },
  logger,
);
// TR-4.16: audit entries past the retention period, monthly, where the owner's
// credentials are available (otherwise run `hamcomms purge-audit`).
if (config.MIGRATION_DATABASE_URL) {
  await queue.schedule(QUEUES.purgeAudit, '0 3 2 * *', null, { tz: 'UTC' });
  await queue.work(QUEUES.purgeAudit, async () => {
    const ownerDb = createDb(config.MIGRATION_DATABASE_URL!, { max: 1 });
    try {
      logger.info({ removed: await purgeAudit(ownerDb) }, 'Old audit entries removed');
    } finally {
      await closeDb(ownerDb);
    }
  });
} else {
  await queue.unschedule(QUEUES.purgeAudit);
}

// Daily backups (TR-11.7), when a backup store is configured.
const backupStore = createBackupStore(config);
if (backupStore) {
  await startBackups({ queue, config, db, storage, store: backupStore, log: logger, reporter });
} else {
  await stopBackupSchedule(queue);
}

async function shutdown(signal: string): Promise<void> {
  logger.info(`${signal} received, shutting down`);
  await app.close();
  await stopQueue(queue);
  await closeDb(db);
  await closeDb(sampleDb);
  await reporter.flush();
  process.exit(0);
}
process.once('SIGINT', () => void shutdown('SIGINT'));
process.once('SIGTERM', () => void shutdown('SIGTERM'));

try {
  await app.listen({ host: config.API_HOST, port: config.API_PORT });
} catch (err) {
  logger.error(err);
  process.exit(1);
}
