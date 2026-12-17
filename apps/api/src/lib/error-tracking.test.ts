import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createTestApp, type TestContext } from '../../test/helpers.ts';
import { createErrorReporter, parseStack, type ErrorReporter } from './error-tracking.ts';

afterEach(() => {
  vi.unstubAllGlobals();
});

function recordFetch() {
  const calls: { url: string; headers: Record<string, string>; lines: unknown[] }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit) => {
      calls.push({
        url,
        headers: init.headers as Record<string, string>,
        lines: String(init.body)
          .split('\n')
          .map((l) => JSON.parse(l) as unknown),
      });
      return new Response(null, { status: 200 });
    }),
  );
  return calls;
}

describe('error tracking (TR-11.13)', () => {
  it('TR-11.13 sends an error to the DSN as a Sentry envelope', async () => {
    const calls = recordFetch();
    const reporter = createErrorReporter('https://abc123@errors.example.org/sub/42', {
      environment: 'production',
    });
    reporter.capture(new TypeError('boom'), { method: 'GET', url: '/api/v1/events?token=secret' });
    await reporter.flush();

    expect(calls).toHaveLength(1);
    const [call] = calls;
    expect(call?.url).toBe('https://errors.example.org/sub/api/42/envelope/');
    expect(call?.headers['x-sentry-auth']).toContain('sentry_key=abc123');
    const event = call?.lines[2] as {
      environment: string;
      exception: { values: { type: string; value: string; stacktrace: { frames: unknown[] } }[] };
      request: { url: string };
    };
    expect(event.environment).toBe('production');
    expect(event.exception.values[0]).toMatchObject({ type: 'TypeError', value: 'boom' });
    expect(event.exception.values[0]?.stacktrace.frames.length).toBeGreaterThan(0);
    expect(event.request.url).not.toContain('secret');
  });

  it('does nothing without a DSN, and never throws when the service is down', async () => {
    const calls = recordFetch();
    createErrorReporter(undefined, { environment: 'test' }).capture(new Error('x'));
    expect(calls).toHaveLength(0);

    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    const failures: unknown[] = [];
    const reporter = createErrorReporter('https://k@errors.example.org/1', {
      environment: 'test',
      onFailure: (err) => failures.push(err),
    });
    reporter.capture(new Error('x'));
    await reporter.flush();
    expect(failures).toHaveLength(1);
  });

  it('reads Chrome and Firefox stacks, oldest frame first', () => {
    expect(
      parseStack(
        'Error: x\n    at inner (https://hamcomms.example/assets/a.js:1:10)\n    at https://hamcomms.example/assets/b.js:2:20',
      ),
    ).toEqual([
      { filename: 'https://hamcomms.example/assets/b.js', lineno: 2, colno: 20 },
      { function: 'inner', filename: 'https://hamcomms.example/assets/a.js', lineno: 1, colno: 10 },
    ]);
    expect(parseStack('inner@https://hamcomms.example/assets/a.js:1:10')).toEqual([
      { function: 'inner', filename: 'https://hamcomms.example/assets/a.js', lineno: 1, colno: 10 },
    ]);
  });

  describe('in the app', () => {
    let t: TestContext;
    const captured: { err: unknown; context: unknown }[] = [];
    const reporter: ErrorReporter = {
      capture: (err, context) => void captured.push({ err, context }),
      flush: async () => {},
    };

    beforeAll(async () => {
      t = await createTestApp({ errorReporter: reporter });
    });
    afterAll(async () => t.close());

    it('TR-11.13 the web app reports its errors through the API, signed out too', async () => {
      const res = await t.app.inject({
        method: 'POST',
        url: '/api/v1/client-errors',
        payload: {
          name: 'TypeError',
          message: "Cannot read properties of undefined (reading 'name')",
          stack: 'TypeError: x\n    at Page (https://hamcomms.example/assets/p.js:1:2)',
          path: '/events/123/staffing',
        },
      });
      expect(res.statusCode).toBe(204);
      expect(captured.at(-1)?.context).toMatchObject({
        platform: 'javascript',
        url: '/events/123/staffing',
      });
      expect((captured.at(-1)?.err as Error).name).toBe('TypeError');

      const empty = await t.app.inject({
        method: 'POST',
        url: '/api/v1/client-errors',
        payload: { message: '', path: '/' },
      });
      expect(empty.statusCode).toBe(400);
    });
  });
});
