import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { text } from 'node:stream/consumers';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createEvent, createUser, resetDatabase, testConfig } from '../../test/helpers.ts';
import { closeDb, createDb, type Database } from '../db/client.ts';
import { files } from '../db/schema/index.ts';
import type { EmailMessage } from '../email/mailer.ts';
import type { Queue } from '../jobs/queue.ts';
import { LocalDiskStorage } from '../storage/local-disk.ts';
import { runBackup, type Dump } from './backup.ts';
import { startBackups } from './backup.jobs.ts';
import { LocalBackupStore } from './store.ts';

const fakeDump =
  (content = 'PGDMP fake dump'): (() => Dump) =>
  () => ({ stream: Readable.from([Buffer.from(content)]), done: Promise.resolve() });

const failingDump = (): Dump => {
  const done = Promise.reject(new Error('pg_dump failed (1): connection refused'));
  done.catch(() => {});
  return { stream: Readable.from([Buffer.from('PGDMP half')]), done };
};

describe('backups (TR-11.7–11.9)', () => {
  let db: Database;
  let work: string;
  let storage: LocalDiskStorage;
  let store: LocalBackupStore;

  beforeAll(() => {
    db = createDb(testConfig().DATABASE_URL);
  });
  afterAll(async () => closeDb(db));
  beforeEach(async () => {
    await resetDatabase();
    if (work) await rm(work, { recursive: true, force: true });
    work = await mkdtemp(path.join(tmpdir(), 'hamcomms-backup-'));
    storage = new LocalDiskStorage(path.join(work, 'uploads'));
    store = new LocalBackupStore(path.join(work, 'backups'));
  });

  const backup = (now: string, dump = fakeDump()) =>
    runBackup({
      db,
      storage,
      store,
      dump,
      keepDaily: 30,
      keepMonthly: 12,
      now: new Date(now),
    });

  async function upload(content: string) {
    const event = await createEvent(db, `Event ${content}`);
    const stored = await storage.put(Buffer.from(content), { extension: 'txt' });
    await db.insert(files).values({
      eventId: event.id,
      originalName: `${content}.txt`,
      contentType: 'text/plain',
      sizeBytes: stored.sizeBytes,
      storageKey: stored.key,
    });
    return stored.key;
  }

  it('TR-11.7 TR-11.8 saves the database and every uploaded file to the backup store', async () => {
    const map = await upload('course map');
    const result = await backup('2026-12-14T09:30:00Z');

    expect(result.database.key).toBe('db/daily/2026-12-14.dump');
    expect(await text(await store.get('db/daily/2026-12-14.dump'))).toBe('PGDMP fake dump');
    expect(result.monthly).toBe('db/monthly/2026-12.dump');
    expect(result.filesCopied).toBe(1);
    expect(await text(await store.get(`files/${map}`))).toBe('course map');
    const latest = JSON.parse(await text(await store.get('db/latest.json')));
    expect(latest.finishedAt).toBe('2026-12-14T09:30:00.000Z');

    // The next day: a new daily dump, no new monthly one, and only new files copied.
    await upload('aid chart');
    const next = await backup('2026-12-15T09:30:00Z');
    expect(next.monthly).toBeNull();
    expect(next.filesCopied).toBe(1);
    expect((await store.list('db/monthly/')).map((o) => o.key)).toEqual([
      'db/monthly/2026-12.dump',
    ]);
  });

  it('TR-11.9 keeps 30 days of daily backups and 12 months of monthly ones', async () => {
    for (const day of ['2026-10-01', '2026-11-13', '2026-11-14', '2026-11-15']) {
      await store.put(`db/daily/${day}.dump`, Buffer.from('old'));
    }
    for (const month of ['2025-11', '2025-12', '2026-01']) {
      await store.put(`db/monthly/${month}.dump`, Buffer.from('old'));
    }
    const result = await backup('2026-12-14T09:30:00Z');

    expect(result.removed.sort()).toEqual([
      'db/daily/2026-10-01.dump',
      'db/daily/2026-11-13.dump',
      'db/daily/2026-11-14.dump',
      'db/monthly/2025-11.dump',
      'db/monthly/2025-12.dump',
    ]);
    expect((await store.list('db/daily/')).map((o) => o.key)).toEqual([
      'db/daily/2026-11-15.dump',
      'db/daily/2026-12-14.dump',
    ]);
    expect((await store.list('db/monthly/')).map((o) => o.key)).toEqual([
      'db/monthly/2026-01.dump',
      'db/monthly/2026-12.dump',
    ]);
  });

  it('TR-11.7 a failed dump leaves no partial backup behind', async () => {
    await expect(backup('2026-12-14T09:30:00Z', failingDump)).rejects.toThrow(/pg_dump failed/);
    expect(await store.list('db/')).toEqual([]);
  });

  it('TR-11.7 tells every active Administrator when the last retry fails', async () => {
    const admin = await createUser(db, { isAdmin: true });
    await createUser(db, { isAdmin: true, deactivatedAt: new Date() });
    await createUser(db);
    const sent: EmailMessage[] = [];
    let handler: ((jobs: object[]) => Promise<void>) | undefined;
    const queue = {
      schedule: async () => {},
      work: async (_name: string, _options: object, h: typeof handler) => {
        handler = h;
        return 'worker';
      },
      send: async (_name: string, message: EmailMessage) => {
        sent.push(message);
        return 'job';
      },
    } as unknown as Queue;
    const log = { info: () => {}, error: () => {} };
    await startBackups({
      queue,
      config: testConfig({ BACKUP_DRIVER: 'local' }),
      db,
      storage,
      store,
      log,
      dump: failingDump,
    });

    await expect(handler!([{ id: '1', retryCount: 0, retryLimit: 2 }])).rejects.toThrow();
    expect(sent).toEqual([]);
    await expect(handler!([{ id: '1', retryCount: 2, retryLimit: 2 }])).rejects.toThrow();
    expect(sent.map((m) => m.to)).toEqual([admin.email]);
    expect(sent[0]?.subject).toBe('HamComms backup failed');
    expect(sent[0]?.text).toContain('connection refused');
  });
});
