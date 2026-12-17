import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { testConfig } from '../test/helpers.ts';
import { buildApp, type App } from './app.ts';
import { closeDb, createDb, type Database } from './db/client.ts';
import { AppError } from './lib/errors.ts';

describe('API app', () => {
  let db: Database;
  let app: App;

  beforeAll(async () => {
    const config = testConfig();
    db = createDb(config.DATABASE_URL);
    app = await buildApp({ config, db });

    // Routes used only by these tests, to exercise the error handler.
    app.post(
      '/test/validate',
      { schema: { body: z.object({ callsign: z.string().min(3), slots: z.number().int() }) } },
      async () => ({ ok: true }),
    );
    app.get('/test/app-error', async () => {
      throw new AppError(409, 'CONFLICT', 'Station number already used.');
    });
    app.get('/test/crash', async () => {
      throw new Error('secret internal detail');
    });
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
    await closeDb(db);
  });

  it('TR-3.9 reports healthy when the database is reachable', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/health' });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ status: 'ok', app: 'HamComms', database: 'ok' });
  });

  it('TR-3.9 reports degraded with 503 when the database is unreachable', async () => {
    const config = testConfig({ DATABASE_URL: 'postgres://nobody:x@127.0.0.1:1/none' });
    const deadDb = createDb(config.DATABASE_URL);
    const deadApp = await buildApp({ config, db: deadDb });

    const res = await deadApp.inject({ method: 'GET', url: '/api/health' });

    expect(res.statusCode).toBe(503);
    expect(res.json()).toMatchObject({ status: 'degraded', database: 'unavailable' });
    await deadApp.close();
    await closeDb(deadDb);
  });

  it('TR-3.3 rejects invalid input with field-level messages', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/test/validate',
      payload: { callsign: 'N0', slots: 'two' },
    });

    expect(res.statusCode).toBe(400);
    const body = res.json();
    expect(body.error.code).toBe('VALIDATION_ERROR');
    expect(Object.keys(body.error.fields)).toEqual(expect.arrayContaining(['callsign', 'slots']));
  });

  it('TR-3.5 returns AppErrors in the standard format', async () => {
    const res = await app.inject({ method: 'GET', url: '/test/app-error' });

    expect(res.statusCode).toBe(409);
    expect(res.json()).toEqual({
      error: { code: 'CONFLICT', message: 'Station number already used.' },
    });
  });

  it('TR-3.5 hides internal details of unexpected errors', async () => {
    const res = await app.inject({ method: 'GET', url: '/test/crash' });

    expect(res.statusCode).toBe(500);
    expect(res.json().error.code).toBe('INTERNAL_ERROR');
    expect(res.body).not.toContain('secret internal detail');
  });

  it('returns 404 in the standard format for unknown routes', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/nope?x=1' });

    expect(res.statusCode).toBe(404);
    expect(res.json()).toEqual({
      error: { code: 'NOT_FOUND', message: 'No route for GET /api/v1/nope.' },
    });
  });

  it('TR-3.4 publishes an OpenAPI description', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/docs/json' });

    expect(res.statusCode).toBe(200);
    expect(res.json().paths).toHaveProperty('/api/health');
  });
});
