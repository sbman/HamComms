import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  cookiesFrom,
  createTestApp,
  createUser,
  resetDatabase,
  signIn,
  TEST_PASSWORD,
  tokenFromEmail,
  type TestContext,
} from '../../test/helpers.ts';
import { passwordResetTokens, sessions, users } from '../db/schema/index.ts';
import { CSRF_COOKIE, SESSION_COOKIE } from './sessions.ts';

describe('authentication', () => {
  let t: TestContext;

  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(async () => t.close());
  beforeEach(async () => {
    await resetDatabase();
    t.emails.length = 0;
  });

  const session = (headers?: Record<string, string>) =>
    t.app.inject({ method: 'GET', url: '/api/v1/auth/session', headers });

  describe('sign-in', () => {
    it('FR-2.2 signs in with email and password and sets secure session cookies', async () => {
      const user = await createUser(t.db, { email: 'n0call@example.org' });

      const { res, headers } = await signIn(t.app, 'N0CALL@Example.org'); // email is case-insensitive

      expect(res.json().user).toMatchObject({ id: user.id, email: 'n0call@example.org' });
      const sessionCookie = res.cookies.find((c) => c.name === SESSION_COOKIE);
      expect(sessionCookie).toMatchObject({ httpOnly: true, sameSite: 'Lax', path: '/' });
      expect(res.cookies.find((c) => c.name === CSRF_COOKIE)?.httpOnly).toBeFalsy();
      expect((await session(headers)).json().user.id).toBe(user.id);
    });

    it('stores only a hash of the session token (TR-5.6)', async () => {
      const user = await createUser(t.db);
      const { res } = await signIn(t.app, user.email);

      const token = cookiesFrom(res)[SESSION_COOKIE]!;
      const [row] = await t.db.select().from(sessions).where(eq(sessions.userId, user.id));
      expect(row?.id).not.toBe(token);
      expect(row?.id).toMatch(/^[0-9a-f]{64}$/);
    });

    it('gives the same answer for an unknown email and a wrong password', async () => {
      const user = await createUser(t.db);
      const login = (email: string, password: string) =>
        t.app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { email, password } });

      const wrongPassword = await login(user.email, 'not-the-password');
      const unknownEmail = await login('nobody@example.org', 'not-the-password');

      expect(wrongPassword.statusCode).toBe(401);
      expect(unknownEmail.statusCode).toBe(401);
      expect(unknownEmail.json()).toEqual(wrongPassword.json());
    });

    it('NFR-2.5 pauses sign-in after 5 failed attempts, even with the right password', async () => {
      const user = await createUser(t.db);
      for (let i = 0; i < 5; i++) {
        await t.app.inject({
          method: 'POST',
          url: '/api/v1/auth/login',
          payload: { email: user.email, password: 'wrong-password-here' },
        });
      }

      const res = await t.app.inject({
        method: 'POST',
        url: '/api/v1/auth/login',
        payload: { email: user.email, password: TEST_PASSWORD },
      });

      expect(res.statusCode).toBe(401);
      const [locked] = await t.db.select().from(users).where(eq(users.id, user.id));
      expect(locked?.lockedUntil?.getTime()).toBeGreaterThan(Date.now());
    });

    it('FR-2.4 refuses deactivated accounts', async () => {
      const user = await createUser(t.db, { deactivatedAt: new Date() });
      const res = await t.app.inject({
        method: 'POST',
        url: '/api/v1/auth/login',
        payload: { email: user.email, password: TEST_PASSWORD },
      });

      expect(res.statusCode).toBe(403);
      expect(res.json().error.code).toBe('ACCOUNT_DISABLED');
    });

    it('TR-5.7 rate-limits sign-in attempts per IP address', async () => {
      const limited = await createTestApp({ config: { AUTH_RATE_LIMIT_PER_MINUTE: '3' } });
      const attempt = () =>
        limited.app.inject({
          method: 'POST',
          url: '/api/v1/auth/login',
          payload: { email: 'x@example.org', password: 'whatever-password' },
        });

      for (let i = 0; i < 3; i++) expect((await attempt()).statusCode).toBe(401);
      expect((await attempt()).statusCode).toBe(429);
      await limited.close();
    });
  });

  describe('sessions', () => {
    it('reports no user when signed out', async () => {
      expect((await session()).json()).toEqual({ user: null });
    });

    it('FR-2.8 sign-out ends the session', async () => {
      const user = await createUser(t.db);
      const { headers } = await signIn(t.app, user.email);

      const res = await t.app.inject({ method: 'POST', url: '/api/v1/auth/logout', headers });

      expect(res.statusCode).toBe(200);
      expect((await session(headers)).json().user).toBeNull();
    });

    it('FR-2.7 ends a session after the inactivity period', async () => {
      const user = await createUser(t.db);
      const { headers } = await signIn(t.app, user.email);
      await t.db
        .update(sessions)
        .set({ lastSeenAt: new Date(Date.now() - 31 * 60_000) })
        .where(eq(sessions.userId, user.id));

      expect((await session(headers)).json().user).toBeNull();
      expect(await t.db.select().from(sessions).where(eq(sessions.userId, user.id))).toHaveLength(
        0,
      );
    });

    it('TR-5.2 ends a session at its absolute expiry, however active', async () => {
      const user = await createUser(t.db);
      const { headers } = await signIn(t.app, user.email);
      await t.db
        .update(sessions)
        .set({ expiresAt: new Date(Date.now() - 1000) })
        .where(eq(sessions.userId, user.id));

      expect((await session(headers)).json().user).toBeNull();
    });

    it('TR-5.13 rejects state-changing requests without the CSRF token', async () => {
      const user = await createUser(t.db);
      const { headers } = await signIn(t.app, user.email);

      const res = await t.app.inject({
        method: 'POST',
        url: '/api/v1/auth/logout',
        headers: { cookie: headers.cookie, 'x-csrf-token': 'forged' },
      });

      expect(res.statusCode).toBe(403);
      expect(res.json().error.code).toBe('CSRF_TOKEN_INVALID');
    });

    it('requires sign-in for protected routes', async () => {
      const res = await t.app.inject({ method: 'GET', url: '/api/v1/events' });
      expect(res.statusCode).toBe(401);
      expect(res.json().error.code).toBe('UNAUTHENTICATED');
    });
  });

  describe('password change (FR-2.6)', () => {
    it('requires the current password', async () => {
      const user = await createUser(t.db);
      const { headers } = await signIn(t.app, user.email);

      const res = await t.app.inject({
        method: 'POST',
        url: '/api/v1/auth/password/change',
        headers,
        payload: { currentPassword: 'wrong-wrong-wrong', newPassword: 'a-brand-new-password' },
      });

      expect(res.statusCode).toBe(400);
      expect(res.json().error.fields).toHaveProperty('currentPassword');
    });

    it('TR-5.5 rejects passwords that contain personal details', async () => {
      const user = await createUser(t.db, { callsign: 'N9XYZ' });
      const { headers } = await signIn(t.app, user.email);

      const res = await t.app.inject({
        method: 'POST',
        url: '/api/v1/auth/password/change',
        headers,
        payload: { currentPassword: TEST_PASSWORD, newPassword: 'my-callsign-n9xyz!' },
      });

      expect(res.statusCode).toBe(400);
      expect(res.json().error.code).toBe('WEAK_PASSWORD');
    });

    it('TR-5.2 changes the password and ends every other session', async () => {
      const user = await createUser(t.db);
      const laptop = await signIn(t.app, user.email);
      const phone = await signIn(t.app, user.email);

      const res = await t.app.inject({
        method: 'POST',
        url: '/api/v1/auth/password/change',
        headers: laptop.headers,
        payload: { currentPassword: TEST_PASSWORD, newPassword: 'a-brand-new-password' },
      });

      expect(res.statusCode).toBe(200);
      expect((await session(phone.headers)).json().user).toBeNull();
      expect((await session(laptop.headers)).json().user).toBeNull(); // replaced by a fresh session
      await expect(signIn(t.app, user.email, 'a-brand-new-password')).resolves.toBeDefined();
    });
  });

  describe('password reset (FR-2.5)', () => {
    const requestReset = (email: string) =>
      t.app.inject({
        method: 'POST',
        url: '/api/v1/auth/password-reset/request',
        payload: { email },
      });
    const confirm = (token: string, password: string) =>
      t.app.inject({
        method: 'POST',
        url: '/api/v1/auth/password-reset/confirm',
        payload: { token, password },
      });

    it('answers the same whether or not the email has an account', async () => {
      const user = await createUser(t.db);

      const known = await requestReset(user.email);
      const unknown = await requestReset('nobody@example.org');

      expect(known.statusCode).toBe(202);
      expect(unknown.statusCode).toBe(202);
      expect(t.emails).toHaveLength(1);
      expect(t.emails[0]?.to).toBe(user.email);
    });

    it('sets a new password with the emailed link, which works only once', async () => {
      const user = await createUser(t.db);
      const before = await signIn(t.app, user.email);
      await requestReset(user.email);
      const token = tokenFromEmail(t.emails[0]);

      expect((await confirm(token, 'a-fresh-new-password')).statusCode).toBe(200);
      expect((await confirm(token, 'another-new-password')).statusCode).toBe(400);
      await expect(signIn(t.app, user.email, 'a-fresh-new-password')).resolves.toBeDefined();
      expect((await session(before.headers)).json().user).toBeNull();
    });

    it('stores only a hash of the reset token and rejects expired links', async () => {
      const user = await createUser(t.db);
      await requestReset(user.email);
      const token = tokenFromEmail(t.emails[0]);
      const [row] = await t.db.select().from(passwordResetTokens);
      expect(row?.tokenHash).not.toBe(token);

      await t.db.update(passwordResetTokens).set({ expiresAt: new Date(Date.now() - 1000) });

      const res = await confirm(token, 'a-fresh-new-password');
      expect(res.statusCode).toBe(400);
      expect(res.json().error.code).toBe('RESET_LINK_INVALID');
    });
  });
});
