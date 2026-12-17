import type { SessionUser } from '@hamcomms/shared';
import { vi } from 'vitest';

type Handler = (body: unknown, init: RequestInit) => Response | Promise<Response>;

/**
 * Replaces fetch with handlers keyed by "METHOD /path" (query string ignored).
 * Unmatched requests get a 404 in the API's error format. Returns the mock so
 * tests can inspect calls.
 */
export function fakeApi(handlers: Record<string, Handler>) {
  const mock = vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = new URL(String(input), 'http://localhost');
    const key = `${init.method ?? 'GET'} ${url.pathname}`;
    const handler = handlers[key];
    if (!handler) {
      return Response.json(
        { error: { code: 'NOT_FOUND', message: `No fake for ${key}` } },
        { status: 404 },
      );
    }
    const body = typeof init.body === 'string' ? JSON.parse(init.body) : undefined;
    return handler(body, init);
  });
  vi.stubGlobal('fetch', mock);
  return mock;
}

export const json =
  (data: unknown, status = 200) =>
  () =>
    Response.json(data, { status });

export function testUser(overrides: Partial<SessionUser> = {}): SessionUser {
  return {
    id: 'user-1',
    email: 'parker@example.org',
    fullName: 'Parker Operator',
    callsign: 'N2OPA',
    kind: 'operator',
    isAdmin: false,
    isEventAdmin: false,
    ownedEventIds: [],
    coordinatorEventIds: [],
    organizerEventIds: [],
    contactSharing: true,
    themePreference: 'system',
    ...overrides,
  };
}

/** Handlers for a signed-in user with a healthy API. */
export function signedInAs(user: SessionUser | null): Record<string, Handler> {
  return {
    'GET /api/v1/auth/session': json({ user }),
    'GET /api/health': json({ status: 'ok', app: 'HamComms', database: 'ok' }),
  };
}
