// `pnpm backup:restore [YYYY-MM-DD | YYYY-MM | list] --yes`: restore a backup
// (TR-11.10). See Docs/Deployment.md, "Restoring from a backup".
//
// Replaces the database at MIGRATION_DATABASE_URL (or DATABASE_URL) with the
// chosen dump, puts back any uploaded files missing from storage, then runs
// the migrations, which re-grant the app role and rebuild the sample data.
// Needs `pg_restore` (included in the Docker image).
import { spawn } from 'node:child_process';
import { createWriteStream } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { DAILY_PREFIX, FILES_PREFIX, MONTHLY_PREFIX } from '../backups/backup.ts';
import { dumpUrl } from '../backups/backup.jobs.ts';
import { createBackupStore } from '../backups/store.ts';
import { loadConfig, loadDotEnv } from '../config.ts';
import { closeDb, createDb } from '../db/client.ts';
import { runMigrations } from '../db/migrate.ts';
import { files, organizationSettings } from '../db/schema/index.ts';
import { createStorage } from '../storage/storage.ts';

loadDotEnv();
const config = loadConfig();
const store = createBackupStore(config);
if (!store) {
  console.error('Backups are off. Set BACKUP_DRIVER and its settings to where the backups are.');
  process.exit(1);
}

const args = process.argv.slice(2);
const which = args.find((a) => !a.startsWith('--')) ?? 'latest';
const dumps = [...(await store.list(DAILY_PREFIX)), ...(await store.list(MONTHLY_PREFIX))]
  .map((o) => o.key)
  .filter((k) => k.endsWith('.dump'));

if (which === 'list') {
  for (const key of dumps) console.log(key);
  process.exit(0);
}

const key =
  which === 'latest'
    ? dumps
        .filter((k) => k.startsWith(DAILY_PREFIX))
        .sort()
        .at(-1)
    : dumps.find((k) => k.endsWith(`/${which}.dump`));
if (!key) {
  console.error(`No backup found for "${which}". Run with "list" to see them.`);
  process.exit(1);
}

const target = new URL(dumpUrl(config));
console.log(`Backup:   ${key}`);
console.log(`Database: ${target.host}${target.pathname} (everything in it will be replaced)`);
if (!args.includes('--yes')) {
  console.log('Nothing changed. Run again with --yes to restore.');
  process.exit(0);
}

const work = await mkdtemp(path.join(tmpdir(), 'hamcomms-restore-'));
try {
  const file = path.join(work, 'backup.dump');
  await pipeline(await store.get(key), createWriteStream(file));

  const password = decodeURIComponent(target.password);
  target.password = '';
  await new Promise<void>((resolve, reject) => {
    const child = spawn(
      'pg_restore',
      [
        '--clean',
        '--if-exists',
        '--no-owner',
        '--no-privileges',
        '--single-transaction',
        '--exit-on-error',
        `--dbname=${target.toString()}`,
        file,
      ],
      { env: { ...process.env, PGPASSWORD: password }, stdio: 'inherit' },
    );
    child.on('error', reject);
    child.on('close', (code) =>
      code === 0 ? resolve() : reject(new Error(`pg_restore failed (${code})`)),
    );
  });
  console.log('Database restored.');

  // Uploaded files the restored database refers to, but storage doesn't have.
  const db = createDb(dumpUrl(config), { max: 2 });
  const storage = createStorage(config);
  let restored = 0;
  let missing = 0;
  try {
    const keys = [
      ...(await db.select({ key: files.storageKey }).from(files)),
      ...(await db.select({ key: organizationSettings.logoKey }).from(organizationSettings)),
    ];
    for (const { key: fileKey } of keys) {
      if (!fileKey || (await storage.exists(fileKey))) continue;
      try {
        await storage.putAt(fileKey, await store.get(`${FILES_PREFIX}${fileKey}`));
        restored += 1;
      } catch {
        missing += 1;
      }
    }
  } finally {
    await closeDb(db);
  }
  console.log(`Files put back: ${restored}.${missing ? ` Not in the backup: ${missing}.` : ''}`);

  await runMigrations({
    ownerUrl: dumpUrl(config),
    appRole: config.DATABASE_APP_ROLE,
    log: console.log,
  });
  console.log('Migrations run. Restore complete.');
} finally {
  await rm(work, { recursive: true, force: true });
}
