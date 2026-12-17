import { afterEach, describe, expect, it, vi } from 'vitest';
import { reportError, resetErrorReports } from './report-error.ts';

afterEach(() => {
  vi.unstubAllGlobals();
  resetErrorReports();
});

describe('reportError (TR-11.13)', () => {
  it('TR-11.13 sends the error, its stack and the page path, at most five times', async () => {
    const bodies: unknown[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, init: RequestInit) => {
        bodies.push(JSON.parse(String(init.body)));
        return new Response(null, { status: 204 });
      }),
    );
    window.history.pushState({}, '', '/events/r1/staffing?tab=2');
    const err = new TypeError('broken');
    for (let i = 0; i < 7; i++) reportError(err, true);
    await vi.waitFor(() => expect(bodies).toHaveLength(5));
    expect(bodies[0]).toMatchObject({
      name: 'TypeError',
      message: 'broken',
      path: '/events/r1/staffing',
    });
    expect((bodies[0] as { stack: string }).stack).toContain('broken');
  });

  it('stays quiet outside production builds', () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    reportError(new Error('dev only'));
    expect(fetch).not.toHaveBeenCalled();
  });
});
