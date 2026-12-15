// `pnpm backup:now`: run the daily backup once, now (TR-11.7). Needs `pg_dump`
// (included in the Docker image) and BACKUP_DRIVER set.
import { pgDump, runBackup } from '../backups/backup.ts';
import { dumpUrl } from '../backups/backup.jobs.ts';
import { createBackupStore } from '../backups/store.ts';
import { loadConfig, loadDotEnv } from '../config.ts';
import { closeDb, createDb } from '../db/client.ts';
import { createStorage } from '../storage/storage.ts';

loadDotEnv();
const config = loadConfig();
const store = createBackupStore(config);
if (!store) {
  console.error('Backups are off. Set BACKUP_DRIVER to local or s3.');
  process.exit(1);
}
const db = createDb(config.DATABASE_URL);
try {
  const result = await runBackup({
    db,
    storage: createStorage(config),
    store,
    dump: () => pgDump(dumpUrl(config)),
    keepDaily: config.BACKUP_KEEP_DAILY,
    keepMonthly: config.BACKUP_KEEP_MONTHLY,
    log: console.log,
  });
  console.log(JSON.stringify(result, null, 2));
} finally {
  await closeDb(db);
}
