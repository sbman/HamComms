import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchHealth } from './api.ts';

describe('fetchHealth', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('returns the health payload', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(Response.json({ status: 'ok', app: 'RaceOrg' })),
    );

    await expect(fetchHealth()).resolves.toEqual({ status: 'ok', app: 'RaceOrg' });
  });

  it('throws when the API responds with an error', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 503 })));

    await expect(fetchHealth()).rejects.toThrow('503');
  });
});
