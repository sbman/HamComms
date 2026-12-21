import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { estimateR2Cost, formatBytes, R2_DEFAULT_PRICES } from '@hamcomms/shared';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  createTestApp,
  createUser,
  resetDatabase,
  signIn,
  testConfig,
  type SignedIn,
  type TestContext,
} from '../../../test/helpers.ts';
import { LocalBackupStore } from '../../backups/store.ts';
import { files, usageWarnings } from '../../db/schema/index.ts';
import type { EmailMessage } from '../../email/mailer.ts';
import { updateSettings } from '../settings/settings.repository.ts';
import {
  createR2Analytics,
  r2PricesFrom,
  R2Unavailable,
  type R2Analytics,
} from './r2-analytics.ts';
import {
  clearUsageCache,
  countEmailSent,
  measureUsage,
  sendUsageWarnings,
} from './usage.service.ts';

const GB = 1024 ** 3;

describe('usage figures (FR-16.5, FR-16.6, TR-13.9)', () => {
  let t: TestContext;
  let admin: SignedIn;
  let store: LocalBackupStore;
  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(async () => t.close());
  beforeEach(async () => {
    await resetDatabase();
    clearUsageCache();
    store = new LocalBackupStore(mkdtempSync(path.join(tmpdir(), 'hamcomms-usage-')));
    admin = await signIn(t.app, (await createUser(t.db, { isAdmin: true })).email);
  });

  it('FR-16.5 measures the database, uploads, backups, emails and counts against the limits', async () => {
    await t.db.insert(files).values({
      originalName: 'map.pdf',
      contentType: 'application/pdf',
      sizeBytes: 3 * 1024 * 1024,
      storageKey: 'uploads/2026/map.pdf',
    });
    await store.put('db/daily/2026-12-18.dump', Buffer.alloc(2048));
    await store.put('files/uploads/2026/map.pdf', Buffer.alloc(1024));
    await countEmailSent(t.db);
    await countEmailSent(t.db);
    await countEmailSent(t.db, new Date('2026-01-15T00:00:00Z')); // another month

    const report = await measureUsage({ db: t.db, backupStore: store, r2: null });
    const byKey = Object.fromEntries(report.figures.map((f) => [f.key, f]));
    expect(byKey.database).toMatchObject({ unit: 'bytes', limit: 15 * GB, warning: false });
    expect(byKey.database!.used).toBeGreaterThan(1024 * 1024);
    expect(byKey.storage).toMatchObject({ used: 3 * 1024 * 1024 + 3072, limit: 10 * GB });
    expect(byKey.storage!.note).toContain('2 files');
    expect(byKey.emails).toMatchObject({ used: 2, limit: null, percent: null, warning: false });
    expect(byKey.emails!.note).toContain('No limit set');
    expect(report.counts).toEqual({ members: 1, events: 0, groups: 0 });
    expect(report.r2).toEqual({ configured: false, available: false });
    expect(report.figures.map((f) => f.key)).not.toContain('r2ClassA');
  });

  it('FR-16.6 warns at the warning level, and emails Administrators once per figure per month', async () => {
    await updateSettings(t.db, { limitEmailsPerMonth: 10, usageWarnPercent: 50 });
    for (let i = 0; i < 6; i += 1) await countEmailSent(t.db);
    const sent: EmailMessage[] = [];
    const deps = {
      db: t.db,
      backupStore: null,
      r2: null,
      config: testConfig(),
      sendEmail: async (m: EmailMessage) => void sent.push(m),
    };

    const report = await measureUsage(deps);
    expect(report.figures.find((f) => f.key === 'emails')).toMatchObject({
      used: 6,
      percent: 60,
      warning: true,
    });
    expect(await sendUsageWarnings(deps)).toBe(1);
    expect(sent).toHaveLength(1);
    expect(sent[0]!.subject).toBe('HamComms: Emails sent this month at 60% of its limit');
    expect(sent[0]!.text).toContain('/admin/usage');
    // Not again this month…
    expect(await sendUsageWarnings(deps)).toBe(0);
    // …but again next month, if it's still past the level.
    expect(await t.db.select().from(usageWarnings)).toHaveLength(1);
  });

  it('FR-16.5 only Administrators see the Usage page', async () => {
    const res = await t.app.inject({
      method: 'GET',
      url: '/api/v1/admin/usage',
      headers: admin.headers,
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().figures.map((f: { key: string }) => f.key)).toEqual([
      'database',
      'storage',
      'emails',
    ]);
    const member = await signIn(t.app, (await createUser(t.db)).email);
    const eventAdmin = await signIn(t.app, (await createUser(t.db, { isEventAdmin: true })).email);
    for (const who of [member, eventAdmin])
      expect(
        (await t.app.inject({ method: 'GET', url: '/api/v1/admin/usage', headers: who.headers }))
          .statusCode,
      ).toBe(403);
  });

  it('FR-16.7 adds Cloudflare R2 figures when configured, and says so when Cloudflare fails', async () => {
    const r2: R2Analytics = {
      month: async () => ({
        storageBytes: 9 * GB,
        objectCount: 120,
        classAOps: 900_000,
        classBOps: 20_000,
      }),
    };
    const report = await measureUsage({ db: t.db, backupStore: null, r2 });
    const byKey = Object.fromEntries(report.figures.map((f) => [f.key, f]));
    expect(report.r2).toEqual({ configured: true, available: true });
    expect(byKey.r2Storage).toMatchObject({ used: 9 * GB, percent: 90, warning: true });
    expect(byKey.r2ClassA).toMatchObject({ used: 900_000, percent: 90, warning: true });
    expect(byKey.r2ClassB).toMatchObject({ used: 20_000, percent: 0, warning: false });

    clearUsageCache();
    const down: R2Analytics = {
      month: async () => {
        throw new R2Unavailable('Cloudflare answered 503.');
      },
    };
    const without = await measureUsage({ db: t.db, backupStore: null, r2: down });
    expect(without.r2).toEqual({
      configured: true,
      available: false,
      note: 'Cloudflare answered 503.',
    });
    expect(without.figures.map((f) => f.key)).toEqual(['database', 'storage', 'emails']);
  });

  it('FR-16.8 estimates the month’s R2 cost from Cloudflare’s figures', async () => {
    const r2: R2Analytics = {
      month: async () => ({
        storageBytes: 140 * GB,
        objectCount: 1_100,
        classAOps: 3_000_000,
        classBOps: 4_000_000,
      }),
    };
    const report = await measureUsage({ db: t.db, backupStore: null, r2 });
    expect(report.r2Cost.source).toBe('cloudflare');
    expect(report.r2Cost.lines).toEqual([
      expect.objectContaining({ key: 'storage', used: 140, free: 10, price: 0.0185, cost: 2.4 }),
      expect.objectContaining({ key: 'classA', used: 3, free: 1, price: 4.5, cost: 9 }),
      // Under the free 10 million.
      expect.objectContaining({ key: 'classB', used: 4, free: 10, price: 0.36, cost: 0 }),
    ]);
    expect(report.r2Cost.total).toBe(11.4);
    // Through the route, with the prices from the configuration.
    const res = await t.app.inject({
      method: 'GET',
      url: '/api/v1/admin/usage',
      headers: admin.headers,
    });
    expect(res.json().r2Cost.lines.map((l: { key: string }) => l.key)).toEqual([
      'storage',
      'classA',
      'classB',
    ]);
  });

  it('FR-16.8 without Cloudflare: storage from the app’s own measure, the map file included', async () => {
    await t.db.insert(files).values({
      originalName: 'map.pdf',
      contentType: 'application/pdf',
      sizeBytes: 2 * GB,
      storageKey: 'uploads/2026/map.pdf',
    });
    let heads = 0;
    const deps = {
      db: t.db,
      backupStore: null,
      r2: null,
      mapFileBytes: async () => {
        heads += 1;
        return 130 * GB;
      },
    };
    const report = await measureUsage(deps);
    expect(report.r2Cost.source).toBe('measured');
    expect(report.r2Cost.lines.map((l) => [l.key, l.used, l.cost])).toEqual([
      ['storage', 132, 2.26],
      ['classA', null, null],
      ['classB', null, null],
    ]);
    expect(report.r2Cost.total).toBe(2.26);
    await measureUsage(deps);
    expect(heads).toBe(1); // the map file's size is kept an hour
    // A bucket that can't answer just leaves the map file out.
    clearUsageCache();
    const failing = await measureUsage({
      ...deps,
      mapFileBytes: async () => {
        throw new Error('no answer');
      },
    });
    expect(failing.r2Cost.lines[0]).toMatchObject({ used: 2, cost: 0 });
  });
});

describe('R2 cost estimate (FR-16.8, TR-13.17)', () => {
  it('charges only what is past each free allowance, to the cent, never below $0', () => {
    const none = estimateR2Cost(
      { storageBytes: 5 * GB, classAOps: 999_999, classBOps: 0 },
      R2_DEFAULT_PRICES,
      'cloudflare',
    );
    expect(none.lines.map((l) => l.cost)).toEqual([0, 0, 0]);
    expect(none.total).toBe(0);
    const some = estimateR2Cost(
      { storageBytes: 10.5 * GB, classAOps: null, classBOps: null },
      { ...R2_DEFAULT_PRICES, storagePerGb: 1 },
      'measured',
    );
    expect(some.lines[0]!.cost).toBe(0.5);
  });

  it('TR-13.17 takes its prices from the configuration, with Cloudflare’s as defaults', () => {
    expect(r2PricesFrom(testConfig())).toEqual(R2_DEFAULT_PRICES);
    expect(
      r2PricesFrom(testConfig({ R2_STORAGE_PRICE_PER_GB: '0.02', R2_FREE_STORAGE_GB: '0' })),
    ).toMatchObject({ storagePerGb: 0.02, freeStorageGb: 0 });
    expect(() => testConfig({ R2_STORAGE_PRICE_PER_GB: '-1' })).toThrow(/R2_STORAGE_PRICE_PER_GB/);
  });
});

describe('Cloudflare R2 analytics client (TR-13.10, NFR-3.7)', () => {
  const original = globalThis.fetch;
  afterEach(() => {
    globalThis.fetch = original;
  });
  const answer = (body: unknown, status = 200) => {
    const sent: { url: string; init: RequestInit }[] = [];
    globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
      sent.push({ url: String(url), init: init ?? {} });
      return Response.json(body, { status });
    }) as typeof fetch;
    return sent;
  };
  const client = createR2Analytics('0123456789abcdef0123456789abcdef', 'read-only-token-xxxxxxxx');
  const now = new Date('2026-12-18T12:00:00Z');

  it('adds up the month: the most each bucket stored, and operations by class', async () => {
    const sent = answer({
      data: {
        viewer: {
          accounts: [
            {
              storage: [
                {
                  max: { objectCount: 10, payloadSize: 1000, metadataSize: 24 },
                  dimensions: { bucketName: 'uploads' },
                },
                {
                  max: { objectCount: 3, payloadSize: 500, metadataSize: 0 },
                  dimensions: { bucketName: 'backups' },
                },
              ],
              operations: [
                { sum: { requests: 40 }, dimensions: { actionType: 'PutObject' } },
                { sum: { requests: 2 }, dimensions: { actionType: 'ListObjects' } },
                { sum: { requests: 300 }, dimensions: { actionType: 'GetObject' } },
                { sum: { requests: 7 }, dimensions: { actionType: 'DeleteObject' } },
              ],
            },
          ],
        },
      },
    });
    expect(await client.month(now)).toEqual({
      storageBytes: 1524,
      objectCount: 13,
      classAOps: 42,
      classBOps: 300,
    });
    expect(sent[0]!.url).toBe('https://api.cloudflare.com/client/v4/graphql');
    expect(new Headers(sent[0]!.init.headers).get('Authorization')).toBe(
      'Bearer read-only-token-xxxxxxxx',
    );
    const variables = JSON.parse(String(sent[0]!.init.body)).variables;
    expect(variables).toEqual({
      account: '0123456789abcdef0123456789abcdef',
      start: '2026-12-01T00:00:00.000Z',
      end: '2026-12-18T12:00:00.000Z',
    });
  });

  it('treats failures, refusals and nonsense as unavailable', async () => {
    answer({ errors: [] }, 503);
    await expect(client.month(now)).rejects.toThrow('Cloudflare answered 503.');
    answer({ errors: [{ message: 'not authorized for that account' }] });
    await expect(client.month(now)).rejects.toThrow('not authorized');
    answer({ data: { viewer: { accounts: [] } } });
    await expect(client.month(now)).rejects.toBeInstanceOf(R2Unavailable);
    answer({ data: { viewer: { accounts: [{ storage: 'lots', operations: [] }] } } });
    await expect(client.month(now)).rejects.toThrow('unexpected answer');
    globalThis.fetch = (async () => {
      throw new Error('offline');
    }) as typeof fetch;
    await expect(client.month(now)).rejects.toThrow("couldn't be reached");
  });
});

describe('formatBytes', () => {
  it('uses powers of 1024 with one decimal below 10', () => {
    expect(formatBytes(1)).toBe('1 byte');
    expect(formatBytes(900)).toBe('900 bytes');
    expect(formatBytes(1536)).toBe('1.5 KB');
    expect(formatBytes(15 * GB)).toBe('15 GB');
  });
});
