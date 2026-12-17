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
import { SoftKey } from '../../test/soft-key.ts';
import { auditLog, mfaRecoveryCodes, securityKeys, type User } from '../db/schema/index.ts';
import { SESSION_COOKIE } from './sessions.ts';

const codeFor = (secret: string, steps = 0) =>
  new TOTP({ secret: Secret.fromBase32(secret), digits: 6, period: 30 }).generate({
    timestamp: Date.now() + steps * 30_000,
  });

const SETTINGS = {
  organizationName: 'HamComms',
  defaultTimeZone: 'UTC',
  tshirtSizes: ['M'],
  invitationExpiryDays: 7,
  sessionInactivityMinutes: 30,
  reportEditDays: 14,
};

describe('security keys (FR-2.9, TR-5.8)', () => {
  let t: TestContext;
  let user: User;
  let asUser: SignedIn;

  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(async () => t.close());
  beforeEach(async () => {
    await resetDatabase();
    user = await createUser(t.db, { fullName: 'Parker Operator' });
    asUser = await signIn(t.app, user.email);
  });

  const call = (who: SignedIn | null, method: string, url: string, payload?: object) =>
    t.app.inject({
      method: method as 'GET',
      url,
      ...(who ? { headers: who.headers } : {}),
      ...(payload ? { payload } : {}),
    });
  const login = (email = user.email) =>
    call(null, 'POST', '/api/v1/auth/login', { email, password: TEST_PASSWORD });

  /** Adds a key for a signed-in user; returns the response. */
  async function addKey(who: SignedIn, key: SoftKey, name = 'Blue YubiKey') {
    const options = (await call(who, 'POST', '/api/v1/auth/mfa/security-keys/options')).json();
    return call(who, 'POST', '/api/v1/auth/mfa/security-keys', {
      name,
      response: key.register(options),
    });
  }

  /** Password, then the key: the whole sign-in. */
  async function signInWithKey(key: SoftKey, email = user.email) {
    const { mfaChallenge: challenge } = (await login(email)).json();
    const options = (
      await call(null, 'POST', '/api/v1/auth/login/security-key/options', { challenge })
    ).json();
    return call(null, 'POST', '/api/v1/auth/login/security-key', {
      challenge,
      response: key.sign(options),
    });
  }

  it('FR-2.9 adds a security key, which then completes signing in', async () => {
    const key = new SoftKey();
    const options = (await call(asUser, 'POST', '/api/v1/auth/mfa/security-keys/options')).json();
    expect(options.rp).toEqual({ id: 'localhost', name: 'HamComms' });
    expect(options.authenticatorSelection).toMatchObject({ userVerification: 'discouraged' });

    const added = await call(asUser, 'POST', '/api/v1/auth/mfa/security-keys', {
      name: '  Blue YubiKey ',
      response: key.register(options),
    });
    expect(added.statusCode).toBe(200);
    expect(added.json().key.name).toBe('Blue YubiKey');
    // The first method turns two-step sign-in on, with recovery codes.
    expect(added.json().recoveryCodes).toHaveLength(10);
    const status = (await call(asUser, 'GET', '/api/v1/auth/mfa')).json();
    expect(status).toMatchObject({ enabled: true, totp: false, recoveryCodesLeft: 10 });
    expect(status.securityKeys.map((k: { name: string }) => k.name)).toEqual(['Blue YubiKey']);

    const first = await login();
    expect(first.json()).toMatchObject({
      user: null,
      mfaMethods: { totp: false, securityKey: true },
    });
    const res = await signInWithKey(key);
    expect(res.statusCode).toBe(200);
    expect(res.json().user.id).toBe(user.id);
    expect(cookiesFrom(res)[SESSION_COOKIE]).toBeTruthy();
    const [stored] = await t.db.select().from(securityKeys).where(eq(securityKeys.userId, user.id));
    expect(stored?.counter).toBe(1);
    expect(stored?.lastUsedAt).toBeInstanceOf(Date);
    // Only the public key is stored.
    expect(Object.keys(stored ?? {})).not.toContain('privateKey');
  });

  it('TR-5.8 a key’s answer works once, and a cloned key’s stale counter is refused', async () => {
    const key = new SoftKey();
    await addKey(asUser, key);

    const { mfaChallenge: challenge } = (await login()).json();
    const options = (
      await call(null, 'POST', '/api/v1/auth/login/security-key/options', { challenge })
    ).json();
    const answer = key.sign(options);
    const ok = await call(null, 'POST', '/api/v1/auth/login/security-key', {
      challenge,
      response: answer,
    });
    expect(ok.statusCode).toBe(200);

    // The same signed answer, sent again for a new sign-in.
    const { mfaChallenge: again } = (await login()).json();
    await call(null, 'POST', '/api/v1/auth/login/security-key/options', { challenge: again });
    const replay = await call(null, 'POST', '/api/v1/auth/login/security-key', {
      challenge: again,
      response: answer,
    });
    expect(replay.statusCode).toBe(401);
    expect(replay.json().error.code).toBe('SECURITY_KEY_INVALID');

    // A fresh signature whose counter didn't go up looks like a cloned key.
    const { mfaChallenge: third } = (await login()).json();
    const thirdOptions = (
      await call(null, 'POST', '/api/v1/auth/login/security-key/options', { challenge: third })
    ).json();
    const stale = await call(null, 'POST', '/api/v1/auth/login/security-key', {
      challenge: third,
      response: key.sign(thirdOptions, { bumpCounter: false }),
    });
    expect(stale.statusCode).toBe(401);
  });

  it('FR-2.9 refuses keys for another site, another account’s key, and a key added twice', async () => {
    const elsewhere = new SoftKey('https://phishing.example');
    const wrongSite = await addKey(asUser, elsewhere);
    expect(wrongSite.statusCode).toBe(400);
    expect(wrongSite.json().error.code).toBe('SECURITY_KEY_INVALID');

    const key = new SoftKey();
    expect((await addKey(asUser, key)).statusCode).toBe(200);
    expect((await addKey(asUser, key, 'Same key again')).statusCode).toBe(409);

    // The registration challenge works once.
    const options = (await call(asUser, 'POST', '/api/v1/auth/mfa/security-keys/options')).json();
    const other = new SoftKey();
    const answer = other.register(options);
    await call(asUser, 'POST', '/api/v1/auth/mfa/security-keys', { name: 'One', response: answer });
    const reuse = await call(asUser, 'POST', '/api/v1/auth/mfa/security-keys', {
      name: 'Two',
      response: answer,
    });
    expect(reuse.statusCode).toBe(409);

    // Someone else's key can't complete this account's sign-in.
    const stranger = await createUser(t.db, { fullName: 'Sam Stranger' });
    const strangerKey = new SoftKey();
    await addKey(await signIn(t.app, stranger.email), strangerKey);
    const res = await signInWithKey(strangerKey, user.email);
    expect(res.statusCode).toBe(401);
  });

  it('FR-2.9 removing a key needs the password; removing the last method turns it off', async () => {
    const key = new SoftKey();
    const { key: added } = (await addKey(asUser, key)).json();

    // An authenticator app added later keeps the same recovery codes.
    const setup = (await call(asUser, 'POST', '/api/v1/auth/mfa/setup')).json();
    const enabled = await call(asUser, 'POST', '/api/v1/auth/mfa/enable', {
      code: codeFor(setup.secret),
    });
    expect(enabled.json().recoveryCodes).toEqual([]);
    expect((await login()).json().mfaMethods).toEqual({ totp: true, securityKey: true });

    const url = `/api/v1/auth/mfa/security-keys/${added.id}`;
    expect((await call(asUser, 'DELETE', url, { password: 'wrong' })).statusCode).toBe(400);
    expect((await call(asUser, 'DELETE', url, { password: TEST_PASSWORD })).statusCode).toBe(200);
    const codes = await t.db
      .select()
      .from(mfaRecoveryCodes)
      .where(eq(mfaRecoveryCodes.userId, user.id));
    expect(codes).toHaveLength(10);

    // Removing the app, the last method, turns two-step sign-in off and the codes go.
    const off = await call(asUser, 'POST', '/api/v1/auth/mfa/disable', { password: TEST_PASSWORD });
    expect(off.statusCode).toBe(200);
    expect((await call(asUser, 'GET', '/api/v1/auth/mfa')).json()).toMatchObject({
      enabled: false,
      recoveryCodesLeft: 0,
    });
    expect((await login()).json().user.id).toBe(user.id);
    const audit = await t.db.select().from(auditLog).where(eq(auditLog.entityId, user.id));
    expect(audit.map((a) => a.changes)).toContainEqual({
      securityKey: ['Blue YubiKey', null],
    });
    expect(audit.map((a) => a.changes)).toContainEqual({
      authenticatorApp: [true, false],
      twoStepSignIn: [true, false],
    });
    // Someone else can't remove your key.
    const second = (await addKey(asUser, new SoftKey())).json().key;
    const stranger = await signIn(t.app, (await createUser(t.db, {})).email);
    const theirs = await call(stranger, 'DELETE', `/api/v1/auth/mfa/security-keys/${second.id}`, {
      password: TEST_PASSWORD,
    });
    expect(theirs.statusCode).toBe(404);
  });

  it('FR-2.9 a key counts when Administrators must use two-step sign-in, and an Administrator reset removes keys', async () => {
    const admin = await createUser(t.db, { isAdmin: true });
    const asAdmin = await signIn(t.app, admin.email);
    const adminKey = new SoftKey();
    const { key } = (await addKey(asAdmin, adminKey)).json();
    const required = { ...SETTINGS, requireAdminMfa: true };
    expect((await call(asAdmin, 'PUT', '/api/v1/admin/settings', required)).statusCode).toBe(200);
    const me = (await call(asAdmin, 'GET', '/api/v1/auth/session')).json().user;
    expect(me.isAdmin).toBe(true);
    expect(me.mfaSetupNeeded).toBeUndefined();
    // The last key can't be removed while it's required.
    const keep = await call(asAdmin, 'DELETE', `/api/v1/auth/mfa/security-keys/${key.id}`, {
      password: TEST_PASSWORD,
    });
    expect(keep.statusCode).toBe(409);

    await addKey(asUser, new SoftKey());
    const listed = (await call(asAdmin, 'GET', '/api/v1/users')).json().users;
    expect(listed.find((u: { id: string }) => u.id === user.id).mfaEnabled).toBe(true);
    const reset = await call(asAdmin, 'POST', `/api/v1/users/${user.id}/mfa-reset`);
    expect(reset.json().user.mfaEnabled).toBe(false);
    expect(await t.db.select().from(securityKeys).where(eq(securityKeys.userId, user.id))).toEqual(
      [],
    );
    expect((await login()).json().user.id).toBe(user.id);

    const relaxed = { ...SETTINGS, requireAdminMfa: false };
    expect((await call(asAdmin, 'PUT', '/api/v1/admin/settings', relaxed)).statusCode).toBe(200);
  });

  it('FR-2.9 a recovery code still signs in when the key is lost', async () => {
    const { recoveryCodes } = (await addKey(asUser, new SoftKey())).json();
    const { mfaChallenge } = (await login()).json();
    const res = await call(null, 'POST', '/api/v1/auth/login/mfa', {
      challenge: mfaChallenge,
      code: recoveryCodes[0],
    });
    expect(res.statusCode).toBe(200);
    // Without a key, the key sign-in options aren't offered.
    const plain = await createUser(t.db, {});
    const asPlain = await signIn(t.app, plain.email);
    const setup = (await call(asPlain, 'POST', '/api/v1/auth/mfa/setup')).json();
    await call(asPlain, 'POST', '/api/v1/auth/mfa/enable', { code: codeFor(setup.secret) });
    const { mfaChallenge: challenge } = (await login(plain.email)).json();
    const noKeys = await call(null, 'POST', '/api/v1/auth/login/security-key/options', {
      challenge,
    });
    expect(noKeys.statusCode).toBe(409);
  });
});
