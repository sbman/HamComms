import { afterEach, describe, expect, it, vi } from 'vitest';
import { api, ApiError, fetchHealth } from './api.ts';

describe('api', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    document.cookie = 'hamcomms_csrf=; max-age=0';
  });

  it('returns the JSON body of a successful response', async () => {
    const health = { status: 'ok', app: 'HamComms', database: 'ok' };
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json(health)));

    await expect(fetchHealth()).resolves.toEqual(health);
  });

  it('TR-3.5 turns a standard error response into an ApiError', async () => {
    const body = {
      error: { code: 'VALIDATION_ERROR', message: 'Bad input.', fields: { callsign: 'Required' } },
    };
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json(body, { status: 400 })));

    const error = await api('/api/v1/things').catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      status: 400,
      code: 'VALIDATION_ERROR',
      message: 'Bad input.',
      fields: { callsign: 'Required' },
    });
  });

  it('handles error responses without a JSON body', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('down', { status: 502 })));

    await expect(api('/api/v1/things')).rejects.toMatchObject({ status: 502, code: 'HTTP_ERROR' });
  });

  it('TR-5.13 sends the CSRF token on state-changing requests only', async () => {
    document.cookie = 'hamcomms_csrf=abc123';
    const fetchMock = vi.fn().mockImplementation(() => Promise.resolve(Response.json({})));
    vi.stubGlobal('fetch', fetchMock);

    await api('/api/v1/things', { method: 'POST', body: { a: 1 } });
    await api('/api/v1/things');

    const headersOf = (call: number) => fetchMock.mock.calls[call]?.[1].headers;
    expect(headersOf(0)).toMatchObject({
      'x-csrf-token': 'abc123',
      'content-type': 'application/json',
    });
    expect(headersOf(1)).not.toHaveProperty('x-csrf-token');
  });
});
