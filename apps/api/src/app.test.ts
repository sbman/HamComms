import { afterAll, describe, expect, it } from 'vitest';
import { buildApp } from './app.ts';

describe('GET /api/health', () => {
  const app = buildApp();

  afterAll(async () => {
    await app.close();
  });

  it('reports the service is up', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/health' });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ status: 'ok', app: 'RaceOrg' });
  });
});
