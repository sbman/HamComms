import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { testConfig } from '../../test/helpers.ts';
import { buildApp, type App } from '../app.ts';
import { closeDb, createDb, type Database } from '../db/client.ts';

const THEME_SCRIPT = "\n      document.documentElement.setAttribute('data-theme', 'dark');\n    ";
const INDEX = `<!doctype html><html><head><script>${THEME_SCRIPT}</script>
<script type="module" src="/assets/index-abc123.js"></script></head><body><div id="root"></div></body></html>`;

describe('serving the web app (TR-11.1)', () => {
  let db: Database;
  let app: App;

  beforeAll(async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'hamcomms-web-'));
    mkdirSync(path.join(root, 'assets'));
    writeFileSync(path.join(root, 'index.html'), INDEX);
    writeFileSync(path.join(root, 'assets', 'index-abc123.js'), 'console.log("hi")');
    writeFileSync(path.join(root, 'favicon.svg'), '<svg xmlns="http://www.w3.org/2000/svg"/>');
    const config = testConfig({ WEB_DIST_PATH: root, NODE_ENV: 'production' });
    db = createDb(config.DATABASE_URL);
    app = await buildApp({ config, db });
    await app.ready();
  });
  afterAll(async () => {
    await app.close();
    await closeDb(db);
  });

  it('TR-5.14 serves the page for any app path, with a strict page CSP allowing only its own inline script', async () => {
    for (const url of ['/', '/events/123/stations', '/login?next=%2Fmine']) {
      const res = await app.inject({ method: 'GET', url });
      expect(res.statusCode).toBe(200);
      expect(res.headers['content-type']).toContain('text/html');
      expect(res.body).toContain('<div id="root">');
      expect(res.headers['cache-control']).toBe('no-cache');
    }
    const res = await app.inject({ method: 'GET', url: '/mine' });
    const csp = String(res.headers['content-security-policy']);
    const hash = createHash('sha256').update(THEME_SCRIPT).digest('base64');
    expect(csp).toContain(`script-src 'self' 'wasm-unsafe-eval' 'sha256-${hash}'`);
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).not.toContain('unsafe-inline');
    expect(csp).not.toContain("'unsafe-eval'");
    expect(res.headers['strict-transport-security']).toBeTruthy();
    expect(res.headers['x-content-type-options']).toBe('nosniff');
  });

  it('caches hashed assets for a year and other files not at all', async () => {
    const asset = await app.inject({ method: 'GET', url: '/assets/index-abc123.js' });
    expect(asset.statusCode).toBe(200);
    expect(asset.body).toBe('console.log("hi")');
    expect(asset.headers['cache-control']).toBe('public, max-age=31536000, immutable');
    const icon = await app.inject({ method: 'GET', url: '/favicon.svg' });
    expect(icon.headers['cache-control']).toBe('no-cache');
  });

  it('keeps API responses and real 404s as they were', async () => {
    const api = await app.inject({ method: 'GET', url: '/api/v1/nothing-here' });
    expect(api.statusCode).toBe(404);
    expect(api.json().error.code).toBe('NOT_FOUND');
    expect(String(api.headers['content-security-policy'])).toContain("default-src 'none'");
    expect((await app.inject({ method: 'GET', url: '/assets/missing.js' })).statusCode).toBe(404);
    expect((await app.inject({ method: 'GET', url: '/../package.json' })).statusCode).not.toBe(200);
    const health = await app.inject({ method: 'GET', url: '/api/health' });
    expect(health.json().status).toBe('ok');
  });
});
