import { spawn } from 'node:child_process';
import type { Readable } from 'node:stream';
import { isNotNull } from 'drizzle-orm';
import type { Database } from '../db/client.ts';
import { files, organizationSettings } from '../db/schema/index.ts';
import type { FileStorage } from '../storage/storage.ts';
import type { BackupStore } from './store.ts';

/** A running database dump: its output, and a promise that settles when it ends. */
export interface Dump {
  stream: Readable;
  done: Promise<void>;
}

export interface BackupDeps {
  /** The live database, to find which uploaded files exist. */
  db: Database;
  storage: FileStorage;
  store: BackupStore;
  dump: () => Dump;
  keepDaily: number;
  keepMonthly: number;
  now?: Date;
  log?: (message: string) => void;
}

export interface BackupResult {
  database: { key: string; sizeBytes: number };
  monthly: string | null;
  filesCopied: number;
  filesMissing: number;
  removed: string[];
}

export const DAILY_PREFIX = 'db/daily/';
export const MONTHLY_PREFIX = 'db/monthly/';
export const FILES_PREFIX = 'files/';
export const LATEST_KEY = 'db/latest.json';

const DAY_MS = 86_400_000;

/**
 * Dumps the database with `pg_dump` (TR-11.7), as the owner, in PostgreSQL's
 * custom format. The sample-data schema is left out (`pnpm db:migrate`
 * rebuilds it), and so is the job queue's schema (migrations reinstall it).
 */
export function pgDump(databaseUrl: string): Dump {
  const url = new URL(databaseUrl);
  const password = decodeURIComponent(url.password);
  url.password = '';
  const child = spawn(
    'pg_dump',
    [
      '--format=custom',
      '--no-owner',
      '--no-privileges',
      '--exclude-schema=sample',
      // The job queue: `hamcomms migrate` installs it afresh, and queued jobs
      // can hold one-time links.
      '--exclude-schema=pgboss',
      // TR-11.7: the FCC licence copy is rebuilt by its weekly import.
      '--exclude-table-data=public.fcc_licences',
      `--dbname=${url.toString()}`,
    ],
    // The password goes in the environment, not the command line.
    { env: { ...process.env, PGPASSWORD: password }, stdio: ['ignore', 'pipe', 'pipe'] },
  );
  let stderr = '';
  child.stderr.on('data', (chunk: Buffer) => (stderr += chunk.toString()));
  const done = new Promise<void>((resolve, reject) => {
    child.on('error', reject);
    child.on('close', (code) =>
      code === 0 ? resolve() : reject(new Error(`pg_dump failed (${code}): ${stderr.trim()}`)),
    );
  });
  return { stream: child.stdout, done };
}

/**
 * One backup run (TR-11.7–11.9):
 * 1. today's database dump under `db/daily/`;
 * 2. the first successful dump of each month also kept under `db/monthly/`;
 * 3. every uploaded file not yet backed up, under `files/` (storage keys
 *    never change, so each file is copied once);
 * 4. daily and monthly dumps past their retention removed.
 *
 * Backed-up files are kept: an older dump may still refer to them.
 */
export async function runBackup(deps: BackupDeps): Promise<BackupResult> {
  const { store, storage, db, log = () => {} } = deps;
  const now = deps.now ?? new Date();
  const day = now.toISOString().slice(0, 10);
  const month = day.slice(0, 7);

  // 1. Database
  const key = `${DAILY_PREFIX}${day}.dump`;
  const dump = deps.dump();
  let sizeBytes: number;
  try {
    [sizeBytes] = await Promise.all([store.put(key, dump.stream), dump.done]);
  } catch (err) {
    dump.stream.destroy();
    await store.delete(key).catch(() => {});
    throw err;
  }
  log(`Database backed up to ${key} (${sizeBytes} bytes).`);

  // 2. Monthly copy
  let monthly: string | null = null;
  const monthlyKey = `${MONTHLY_PREFIX}${month}.dump`;
  if (deps.keepMonthly > 0 && !(await store.list(monthlyKey)).length) {
    await store.put(monthlyKey, await store.get(key));
    monthly = monthlyKey;
  }

  // 3. Uploaded files
  const stored = await db.select({ key: files.storageKey }).from(files);
  const logos = await db
    .select({ key: organizationSettings.logoKey })
    .from(organizationSettings)
    .where(isNotNull(organizationSettings.logoKey));
  const backedUp = new Set((await store.list(FILES_PREFIX)).map((o) => o.key));
  let filesCopied = 0;
  let filesMissing = 0;
  for (const { key: fileKey } of [...stored, ...logos]) {
    if (!fileKey || backedUp.has(`${FILES_PREFIX}${fileKey}`)) continue;
    let content: Readable;
    try {
      content = await storage.get(fileKey);
    } catch {
      filesMissing += 1;
      continue;
    }
    await store.put(`${FILES_PREFIX}${fileKey}`, content);
    filesCopied += 1;
  }
  if (filesMissing) log(`${filesMissing} uploaded files were missing from storage.`);

  // 4. Retention
  const removed: string[] = [];
  const oldestDay = new Date(now.getTime() - deps.keepDaily * DAY_MS).toISOString().slice(0, 10);
  for (const o of await store.list(DAILY_PREFIX)) {
    const date = o.key.slice(DAILY_PREFIX.length, DAILY_PREFIX.length + 10);
    if (date <= oldestDay) removed.push(o.key);
  }
  const oldest = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - deps.keepMonthly, 1));
  const oldestMonth = oldest.toISOString().slice(0, 7);
  for (const o of await store.list(MONTHLY_PREFIX)) {
    const m = o.key.slice(MONTHLY_PREFIX.length, MONTHLY_PREFIX.length + 7);
    if (m <= oldestMonth) removed.push(o.key);
  }
  for (const old of removed) await store.delete(old);

  const result = { database: { key, sizeBytes }, monthly, filesCopied, filesMissing, removed };
  await store.put(
    LATEST_KEY,
    Buffer.from(JSON.stringify({ finishedAt: now.toISOString(), ...result }, null, 2)),
  );
  return result;
}
