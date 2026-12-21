import { CreateBucketCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { GenericContainer, Wait, type StartedTestContainer } from 'testcontainers';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { testConfig } from '../../test/helpers.ts';
import { buildApp, type App } from '../app.ts';
import { MapDataMeter, type MapDataLimits } from './map-data.ts';
import { closeDb, createDb, type Database } from '../db/client.ts';

/** A folder like the one `pnpm maps:dev-tiles` makes, with made-up contents. */
function mapFolder() {
  const dir = mkdtempSync(path.join(tmpdir(), 'hamcomms-map-'));
  writeFileSync(path.join(dir, 'region.pmtiles'), 'PMTiles0123456789');
  writeFileSync(path.join(dir, 'secret.txt'), 'not map data');
  mkdirSync(path.join(dir, 'fonts', 'Noto Sans Regular'), { recursive: true });
  writeFileSync(path.join(dir, 'fonts', 'Noto Sans Regular', '0-255.pbf'), 'glyphs');
  return dir;
}

function webRoot() {
  const root = mkdtempSync(path.join(tmpdir(), 'hamcomms-web-'));
  writeFileSync(path.join(root, 'index.html'), '<!doctype html><div id="root"></div>');
  return root;
}

describe('map data (TR-13.12, TR-13.13)', () => {
  const opened: { app: App; db: Database }[] = [];
  const start = async (config: Record<string, string>, mapDataLimits?: MapDataLimits) => {
    const c = testConfig(config);
    const db = createDb(c.DATABASE_URL);
    const app = await buildApp({ config: c, db, mapDataLimits });
    await app.ready();
    opened.push({ app, db });
    return app;
  };
  afterAll(async () => {
    for (const { app, db } of opened) {
      await app.close();
      await closeDb(db);
    }
  });
  const mapOf = async (app: App) =>
    (await app.inject({ method: 'GET', url: '/api/v1/branding' })).json().map;

  it('NFR-1.10 maps are off unless configured, and the page CSP allows no other site', async () => {
    const app = await start({ WEB_DIST_PATH: webRoot(), NODE_ENV: 'production' });
    expect(await mapOf(app)).toBeNull();
    const page = await app.inject({ method: 'GET', url: '/' });
    expect(page.headers['content-security-policy']).toContain("connect-src 'self' data:;");
    // A configured file that isn't there leaves maps off too.
    expect(await mapOf(await start({ MAP_TILES_FILE: '/nowhere/planet.pmtiles' }))).toBeNull();
  });

  it('NFR-2.10 tiles from the deployment’s own bucket: only that origin is added to the CSP', async () => {
    const app = await start({
      WEB_DIST_PATH: webRoot(),
      NODE_ENV: 'production',
      MAP_TILES_URL: 'https://tiles.hamcomms.example/planet.pmtiles',
    });
    expect(await mapOf(app)).toEqual({
      tilesUrl: 'https://tiles.hamcomms.example/planet.pmtiles',
      assetsUrl: 'https://tiles.hamcomms.example',
    });
    const page = await app.inject({ method: 'GET', url: '/' });
    expect(page.headers['content-security-policy']).toContain(
      "connect-src 'self' data: https://tiles.hamcomms.example;",
    );
  });

  it('TR-13.13 serves a local tile file in ranges, with its fonts, and nothing else in its folder', async () => {
    const dir = mapFolder();
    const app = await start({ MAP_TILES_FILE: path.join(dir, 'region.pmtiles') });
    expect(await mapOf(app)).toEqual({
      tilesUrl: '/api/map-data/region.pmtiles',
      assetsUrl: '/api/map-data',
    });
    const part = await app.inject({
      method: 'GET',
      url: '/api/map-data/region.pmtiles',
      headers: { range: 'bytes=0-6' },
    });
    expect(part.statusCode).toBe(206);
    expect(part.body).toBe('PMTiles');
    const font = await app.inject({
      method: 'GET',
      url: '/api/map-data/fonts/Noto%20Sans%20Regular/0-255.pbf',
    });
    expect(font.statusCode).toBe(200);
    expect(font.body).toBe('glyphs');
    for (const url of [
      '/api/map-data/secret.txt',
      '/api/map-data/',
      '/api/map-data/fonts/../secret.txt',
      '/api/map-data/%2e%2e/%2e%2e/package.json',
    ]) {
      const res = await app.inject({ method: 'GET', url });
      expect(res.statusCode, url).toBeGreaterThanOrEqual(400);
      expect(res.body).not.toContain('not map data');
    }
  });

  it('TR-13.16 the local tile file answers only single closed ranges up to the cap', async () => {
    const dir = mapFolder();
    const app = await start(
      { MAP_TILES_FILE: path.join(dir, 'region.pmtiles') },
      { maxRangeBytes: 7, requestsPerMinute: 100, bytesPerHour: 10_000 },
    );
    const get = (range?: string) =>
      app.inject({
        method: 'GET',
        url: '/api/map-data/region.pmtiles',
        headers: range ? { range } : {},
      });
    expect((await get('bytes=0-6')).statusCode).toBe(206);
    for (const range of [
      undefined,
      'bytes=0-',
      'bytes=0-7',
      'bytes=0-1,3-4',
      'bytes=-5',
      'bytes=6-2',
    ]) {
      const res = await get(range);
      expect(res.statusCode, range).toBe(416);
      expect(res.json().error.code).toBe('BAD_RANGE');
    }
    // Fonts are small whole files.
    const font = await app.inject({
      method: 'GET',
      url: '/api/map-data/fonts/Noto%20Sans%20Regular/0-255.pbf',
    });
    expect(font.statusCode).toBe(200);
  });

  it('TR-13.16 limits requests a minute and bytes an hour per address', async () => {
    const dir = mapFolder();
    const app = await start(
      { MAP_TILES_FILE: path.join(dir, 'region.pmtiles') },
      { maxRangeBytes: 100, requestsPerMinute: 3, bytesPerHour: 1_000 },
    );
    const get = (remoteAddress: string) =>
      app.inject({
        method: 'GET',
        url: '/api/map-data/region.pmtiles',
        headers: { range: 'bytes=0-6' },
        remoteAddress,
      });
    for (let i = 0; i < 3; i++) expect((await get('192.0.2.1')).statusCode).toBe(206);
    const refused = await get('192.0.2.1');
    expect(refused.statusCode).toBe(429);
    expect(refused.json().error.code).toBe('MAP_DATA_LIMIT');
    expect(Number(refused.headers['retry-after'])).toBeGreaterThan(0);
    // Another address isn't affected, nor the rest of the app.
    expect((await get('192.0.2.2')).statusCode).toBe(206);
    expect(
      (await app.inject({ method: 'GET', url: '/api/v1/branding', remoteAddress: '192.0.2.1' }))
        .statusCode,
    ).toBe(200);
  });
});

describe('MapDataMeter (TR-13.16)', () => {
  const limits = { maxRangeBytes: 100, requestsPerMinute: 2, bytesPerHour: 50 };

  it('allows a number of requests a minute, then again in the next minute', () => {
    let t = Date.UTC(2026, 11, 21, 10, 0, 30);
    const meter = new MapDataMeter(limits, () => t);
    expect(meter.admit('a')).toBe(0);
    expect(meter.admit('a')).toBe(0);
    expect(meter.admit('a')).toBe(30); // seconds to the next minute
    expect(meter.admit('b')).toBe(0);
    t += 30_000;
    expect(meter.admit('a')).toBe(0);
  });

  it('stops an address after its bytes this hour, until the next hour', () => {
    let t = Date.UTC(2026, 11, 21, 10, 59, 0);
    const meter = new MapDataMeter({ ...limits, requestsPerMinute: 1000 }, () => t);
    expect(meter.admit('a')).toBe(0);
    meter.sent('a', 30);
    expect(meter.admit('a')).toBe(0);
    meter.sent('a', 30);
    expect(meter.admit('a')).toBe(60); // a minute to the next hour
    meter.sent('a', Number.NaN); // an answer without a length adds nothing
    t += 60_000;
    expect(meter.admit('a')).toBe(0);
  });
});

// The same S3-compatible test server as the storage tests (Adobe S3Mock), standing in for R2.
const S3MOCK =
  'adobe/s3mock@sha256:ab01a6946750f451ca215a47e91030695b260e4003b8a5a6201d25029b8fca92';

describe('map data passed through from a private bucket (TR-13.13, NFR-2.10)', () => {
  let container: StartedTestContainer;
  let app: App;
  let db: Database;
  let endpoint: string;

  beforeAll(async () => {
    container = await new GenericContainer(S3MOCK)
      .withExposedPorts(9090)
      .withWaitStrategy(Wait.forHttp('/', 9090).forStatusCodeMatching((s) => s < 500))
      .start();
    endpoint = `http://${container.getHost()}:${container.getMappedPort(9090)}`;
    const client = new S3Client({
      endpoint,
      region: 'us-east-1',
      forcePathStyle: true,
      credentials: { accessKeyId: 'test', secretAccessKey: 'test' },
    });
    await client.send(new CreateBucketCommand({ Bucket: 'hamcomms-tiles' }));
    for (const [Key, Body] of [
      ['planet.pmtiles', 'PMTiles0123456789'],
      ['fonts/Noto Sans Regular/0-255.pbf', 'glyphs'],
      ['secret.txt', 'not map data'],
    ])
      await client.send(new PutObjectCommand({ Bucket: 'hamcomms-tiles', Key, Body }));
    client.destroy();
    const config = testConfig({
      WEB_DIST_PATH: webRoot(),
      NODE_ENV: 'production',
      MAP_TILES_S3_ENDPOINT: endpoint,
      MAP_TILES_S3_BUCKET: 'hamcomms-tiles',
      MAP_TILES_S3_ACCESS_KEY_ID: 'test',
      MAP_TILES_S3_SECRET_ACCESS_KEY: 'test',
    });
    db = createDb(config.DATABASE_URL);
    app = await buildApp({ config, db });
    await app.ready();
  }, 180_000);
  afterAll(async () => {
    await app?.close();
    if (db) await closeDb(db);
    await container?.stop();
  });

  it('serves the tiles in ranges from the app’s own address, with no other site in the CSP', async () => {
    const branding = (await app.inject({ method: 'GET', url: '/api/v1/branding' })).json();
    expect(branding.map).toEqual({
      tilesUrl: '/api/map-data/planet.pmtiles',
      assetsUrl: '/api/map-data',
    });
    const page = await app.inject({ method: 'GET', url: '/' });
    expect(page.headers['content-security-policy']).toContain("connect-src 'self' data:;");

    const part = await app.inject({
      method: 'GET',
      url: '/api/map-data/planet.pmtiles',
      headers: { range: 'bytes=0-6' },
    });
    expect(part.statusCode).toBe(206);
    expect(part.body).toBe('PMTiles');
    expect(part.headers['content-range']).toBe('bytes 0-6/17');
    expect(part.headers['accept-ranges']).toBe('bytes');
    expect(part.headers['cache-control']).toBe('public, max-age=86400');

    const font = await app.inject({
      method: 'GET',
      url: '/api/map-data/fonts/Noto%20Sans%20Regular/0-255.pbf',
    });
    expect(font.statusCode).toBe(200);
    expect(font.body).toBe('glyphs');
    expect(font.headers['content-type']).toBe('application/x-protobuf');
  });

  it('passes on nothing else from the bucket, and refuses odd ranges', async () => {
    for (const url of [
      '/api/map-data/secret.txt',
      '/api/map-data/fonts/../secret.txt',
      '/api/map-data/fonts/%2e%2e/secret.txt',
      '/api/map-data/fonts/Noto%20Sans%20Regular/9999-10254.pbf',
    ]) {
      const res = await app.inject({ method: 'GET', url });
      expect(res.statusCode, url).toBe(404);
      expect(res.body).not.toContain('not map data');
    }
    for (const range of [undefined, 'bytes=0-1,5-6', 'bytes=0-', `bytes=0-${4 * 1024 * 1024}`]) {
      const odd = await app.inject({
        method: 'GET',
        url: '/api/map-data/planet.pmtiles',
        headers: range ? { range } : {},
      });
      expect(odd.statusCode, range).toBe(416);
    }
    // TR-13.16: a range up to 4 MiB is fine (the bucket stops at the file's end).
    const most = await app.inject({
      method: 'GET',
      url: '/api/map-data/planet.pmtiles',
      headers: { range: `bytes=0-${4 * 1024 * 1024 - 1}` },
    });
    expect(most.statusCode).toBe(206);
    expect(most.body).toBe('PMTiles0123456789');
  });

  it('TR-11.6 needs all four bucket settings together', () => {
    expect(() => testConfig({ MAP_TILES_S3_BUCKET: 'hamcomms-tiles' })).toThrow(
      /MAP_TILES_S3_ENDPOINT/,
    );
  });
});
