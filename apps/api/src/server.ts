import { buildApp } from './app.ts';
import { ConfigError, loadConfig, loadDotEnv, type Config } from './config.ts';
import { closeDb, createDb } from './db/client.ts';
import { SAMPLE_SCHEMA } from './db/sample-data.ts';
import { startEmailWorker } from './email/email.jobs.ts';
import { createSmtpMailer } from './email/mailer.ts';
import { startQueue, stopQueue } from './jobs/queue.ts';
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
const db = createDb(config.DATABASE_URL);
// Role preview sample data (FR-1.13): same database, sample schema first.
const sampleDb = createDb(config.DATABASE_URL, { searchPath: [SAMPLE_SCHEMA, 'public'], max: 3 });
const queue = await startQueue(config.DATABASE_URL, {
  onError: (err) => logger.error({ err }, 'Job queue error'),
});
const app = await buildApp({
  config,
  db,
  sampleDb,
  logger,
  queue,
  storage: createStorage(config),
});
await startEmailWorker(queue, createSmtpMailer(config), logger);

async function shutdown(signal: string): Promise<void> {
  logger.info(`${signal} received, shutting down`);
  await app.close();
  await stopQueue(queue);
  await closeDb(db);
  await closeDb(sampleDb);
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
