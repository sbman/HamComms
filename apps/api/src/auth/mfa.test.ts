import { eq } from 'drizzle-orm';
import { Secret, TOTP } from 'otpauth';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  cookiesFrom,
  createTestApp,
  createUser,
  resetDatabase,
  signIn,
  TEST_PASSWORD,
  type SignedIn,
  type TestContext,
} from '../../test/helpers.ts';
import { users, type User } from '../db/schema/index.ts';
import { SESSION_COOKIE } from './sessions.ts';

const KEY = Buffer.alloc(32, 7).toString('base64');

/** The code an authenticator app shows `steps` periods from now. */
const codeFor = (secret: string, steps = 0) =>
  new TOTP({ secret: Secret.fromBase32(secret), digits: 6, period: 30 }).generate({
    timestamp: Date.now() + steps * 30_000,
  });

describe('two-step sign-in (FR-2.9, TR-5.8)', () => {
  let t: TestContext;
  let user: User;
  let asUser: SignedIn;

  beforeAll(async () => {
    t = await createTestApp({ config: { MFA_SECRET_KEY: KEY } });
  });
  afterAll(async () => t.close());
  beforeEach(async () => {
    await resetDatabase();
    user = await createUser(t.db, { fullName: 'Parker Operator' });
    asUser = await signIn(t.app, user.email);
  });

  const call = (
    who: SignedIn | null,
    method: 'GET' | 'POST' | 'PUT',
    url: string,
    payload?: object,
  ) =>
    t.app.inject({
      method,
      url,
      ...(who ? { headers: who.headers } : {}),
      ...(payload ? { payload } : {}),
    });
  const login = (email: string, password = TEST_PASSWORD) =>
    call(null, 'POST', '/api/v1/auth/login', { email, password });

  /** Turns two-step sign-in on for a signed-in user; returns the secret and recovery codes. */
  async function enable(who: SignedIn) {
    const setup = (await call(who, 'POST', '/api/v1/auth/mfa/setup')).json();
    const res = await call(who, 'POST', '/api/v1/auth/mfa/enable', { code: codeFor(setup.secret) });
    expect(res.statusCode).toBe(200);
    return { secret: setup.secret as string, codes: res.json().recoveryCodes as string[] };
  }

  it('FR-2.9 sets up an authenticator app, confirmed with a code', async () => {
    const setup = await call(asUser, 'POST', '/api/v1/auth/mfa/setup');
    expect(setup.statusCode).toBe(200);
    const { secret, otpauthUrl, qr } = setup.json();
    expect(otpauthUrl).toContain('otpauth://totp/');
    expect(qr.size).toBeGreaterThan(20);
    expect(qr.path).toMatch(/^M\d+ \d+h1v1h-1z/);

    const wrong = await call(asUser, 'POST', '/api/v1/auth/mfa/enable', { code: '000000' });
    expect(wrong.statusCode).toBe(400);
    expect(wrong.json().error.fields.code).toContain('isn’t right');

    const res = await call(asUser, 'POST', '/api/v1/auth/mfa/enable', { code: codeFor(secret) });
    expect(res.statusCode).toBe(200);
    expect(res.json().recoveryCodes).toHaveLength(10);
    expect((await call(asUser, 'GET', '/api/v1/auth/mfa')).json()).toEqual({
      enabled: true,
      totp: true,
      securityKeys: [],
      recoveryCodesLeft: 10,
      required: false,
    });
    // TR-5.8: the secret is encrypted at rest.
    const [row] = await t.db.select().from(users).where(eq(users.id, user.id));
    expect(row?.totpSecret).toMatch(/^v1:/);
    expect(row?.totpSecret).not.toContain(secret);
  });

  it('FR-2.9 signing in then needs a code, which works only once', async () => {
    const { secret } = await enable(asUser);
    const first = await login(user.email);
    expect(first.statusCode).toBe(200);
    expect(first.json().user).toBeNull();
    expect(cookiesFrom(first)[SESSION_COOKIE]).toBeUndefined();
    const { mfaChallenge } = first.json();

    // The code used to turn it on can't be used again.
    const replay = await call(null, 'POST', '/api/v1/auth/login/mfa', {
      challenge: mfaChallenge,
      code: codeFor(secret),
    });
    expect(replay.statusCode).toBe(401);
    expect(replay.json().error.code).toBe('INVALID_MFA_CODE');

    const next = codeFor(secret, 1);
    const ok = await call(null, 'POST', '/api/v1/auth/login/mfa', {
      challenge: mfaChallenge,
      code: next,
    });
    expect(ok.statusCode).toBe(200);
    expect(ok.json().user.id).toBe(user.id);
    expect(cookiesFrom(ok)[SESSION_COOKIE]).toBeTruthy();

    // The challenge is used up, and so is the code.
    const again = await login(user.email);
    const reuse = await call(null, 'POST', '/api/v1/auth/login/mfa', {
      challenge: again.json().mfaChallenge,
      code: next,
    });
    expect(reuse.statusCode).toBe(401);
    const old = await call(null, 'POST', '/api/v1/auth/login/mfa', {
      challenge: mfaChallenge,
      code: codeFor(secret, -1),
    });
    expect(old.json().error.code).toBe('MFA_CHALLENGE_EXPIRED');
  });

  it('TR-5.8 a recovery code signs in once', async () => {
    const { codes } = await enable(asUser);
    const challenge = async () => (await login(user.email)).json().mfaChallenge as string;
    const typed = codes[0]!.toUpperCase().replace('-', ' ');
    const ok = await call(null, 'POST', '/api/v1/auth/login/mfa', {
      challenge: await challenge(),
      code: typed,
    });
    expect(ok.statusCode).toBe(200);
    const twice = await call(null, 'POST', '/api/v1/auth/login/mfa', {
      challenge: await challenge(),
      code: codes[0],
    });
    expect(twice.statusCode).toBe(401);
    const status = (await call(asUser, 'GET', '/api/v1/auth/mfa')).json();
    expect(status.recoveryCodesLeft).toBe(9);
  });

  it('FR-2.9 a sign-in ends after five wrong codes', async () => {
    const { secret } = await enable(asUser);
    const { mfaChallenge } = (await login(user.email)).json();
    for (let i = 0; i < 5; i++) {
      await call(null, 'POST', '/api/v1/auth/login/mfa', {
        challenge: mfaChallenge,
        code: '123456',
      });
    }
    const res = await call(null, 'POST', '/api/v1/auth/login/mfa', {
      challenge: mfaChallenge,
      code: codeFor(secret, 1),
    });
    expect(res.json().error.code).toBe('MFA_CHALLENGE_EXPIRED');
  });

  it('FR-2.9 turning it off or replacing recovery codes needs the password', async () => {
    await enable(asUser);
    const wrong = await call(asUser, 'POST', '/api/v1/auth/mfa/disable', { password: 'nope' });
    expect(wrong.statusCode).toBe(400);
    const codes = await call(asUser, 'POST', '/api/v1/auth/mfa/recovery-codes', {
      password: TEST_PASSWORD,
    });
    expect(codes.json().recoveryCodes).toHaveLength(10);
    const off = await call(asUser, 'POST', '/api/v1/auth/mfa/disable', { password: TEST_PASSWORD });
    expect(off.statusCode).toBe(200);
    expect((await login(user.email)).json().user.id).toBe(user.id);
  });

  it('FR-2.9 when required, Administrators without it have Operator rights until they set it up', async () => {
    const admin = await createUser(t.db, { isAdmin: true });
    const asAdmin = await signIn(t.app, admin.email);
    const settings = {
      organizationName: 'HamComms',
      defaultTimeZone: 'UTC',
      tshirtSizes: ['M'],
      invitationExpiryDays: 7,
      sessionInactivityMinutes: 30,
      reportEditDays: 14,
      requireAdminMfa: true,
    };
    // An Administrator can't require it before setting it up themselves.
    const refused = await call(asAdmin, 'PUT', '/api/v1/admin/settings', settings);
    expect(refused.statusCode).toBe(400);
    expect(refused.json().error.fields.requireAdminMfa).toContain('first');
    await enable(asAdmin);
    expect((await call(asAdmin, 'PUT', '/api/v1/admin/settings', settings)).statusCode).toBe(200);

    const other = await createUser(t.db, { isAdmin: true });
    const asOther = await signIn(t.app, other.email);
    const me = (await call(asOther, 'GET', '/api/v1/auth/session')).json().user;
    expect(me).toMatchObject({ isAdmin: false, mfaSetupNeeded: true });
    expect((await call(asOther, 'GET', '/api/v1/users')).statusCode).toBe(403);
    expect((await call(asOther, 'GET', '/api/v1/auth/mfa')).json().required).toBe(true);
    await enable(asOther);
    const after = (await call(asOther, 'GET', '/api/v1/auth/session')).json().user;
    expect(after.isAdmin).toBe(true);
    expect(after.mfaSetupNeeded).toBeUndefined();
    const keep = await call(asOther, 'POST', '/api/v1/auth/mfa/disable', {
      password: TEST_PASSWORD,
    });
    expect(keep.statusCode).toBe(409);
    // Through the API, which also clears the settings cache for the next tests.
    const reset = { ...settings, requireAdminMfa: false };
    expect((await call(asAdmin, 'PUT', '/api/v1/admin/settings', reset)).statusCode).toBe(200);
  });

  it('FR-2.9 an Administrator turns off two-step sign-in for someone who lost their phone', async () => {
    await enable(asUser);
    const admin = await createUser(t.db, { isAdmin: true });
    const asAdmin = await signIn(t.app, admin.email);
    const listed = (await call(asAdmin, 'GET', '/api/v1/users')).json().users;
    expect(listed.find((u: { id: string }) => u.id === user.id).mfaEnabled).toBe(true);
    const res = await call(asAdmin, 'POST', `/api/v1/users/${user.id}/mfa-reset`);
    expect(res.statusCode).toBe(200);
    expect(res.json().user.mfaEnabled).toBe(false);
    expect((await login(user.email)).json().user.id).toBe(user.id);
    expect((await call(asUser, 'POST', `/api/v1/users/${admin.id}/mfa-reset`)).statusCode).toBe(
      403,
    );
  });
});
