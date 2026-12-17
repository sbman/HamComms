import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  createTestApp,
  createUser,
  resetDatabase,
  signIn,
  TEST_PASSWORD,
  tokenFromEmail,
  type SignedIn,
  type TestContext,
} from '../../test/helpers.ts';
import { auditLog, emailChangeTokens, passwordResetTokens, type User } from '../db/schema/index.ts';

describe('changing your own sign-in email (FR-7.5)', () => {
  let t: TestContext;
  let user: User;
  let asUser: SignedIn;

  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(async () => t.close());
  beforeEach(async () => {
    await resetDatabase();
    t.emails.length = 0;
    user = await createUser(t.db, { email: 'parker@hamcomms.test', fullName: 'Parker Operator' });
    asUser = await signIn(t.app, user.email);
  });

  const call = (who: SignedIn | null, method: string, url: string, payload?: object) =>
    t.app.inject({
      method: method as 'GET',
      url,
      ...(who ? { headers: who.headers } : {}),
      ...(payload ? { payload } : {}),
    });
  const ask = (newEmail: string, password = TEST_PASSWORD, who = asUser) =>
    call(who, 'POST', '/api/v1/auth/email-change', { newEmail, password });
  const confirm = (token: string, who: SignedIn | null = null) =>
    call(who, 'POST', '/api/v1/auth/email-change/confirm', { token });
  const emailTo = (address: string) => t.emails.filter((e) => e.to === address).at(-1);

  it('FR-7.5 checks the password and the new address before sending anything', async () => {
    const wrong = await ask('new@hamcomms.test', 'not-my-password');
    expect(wrong.statusCode).toBe(400);
    expect(wrong.json().error.fields.password).toBeTruthy();
    const same = await ask('PARKER@hamcomms.test');
    expect(same.json().error.fields.newEmail).toContain('already your sign-in email');
    await createUser(t.db, { email: 'taken@hamcomms.test' });
    const taken = await ask('taken@hamcomms.test');
    expect(taken.statusCode).toBe(409);
    expect(taken.json().error.code).toBe('EMAIL_TAKEN');
    expect(t.emails).toHaveLength(0);
  });

  it('FR-7.5 sends a link to the new address and a notice to the old one; nothing changes until it is used', async () => {
    const res = await ask(' New.Address@HamComms.test ');
    expect(res.statusCode).toBe(202);
    expect(res.json().pending.newEmail).toBe('new.address@hamcomms.test');
    expect((await call(asUser, 'GET', '/api/v1/auth/email-change')).json().pending).toMatchObject({
      newEmail: 'new.address@hamcomms.test',
    });

    const link = emailTo('new.address@hamcomms.test');
    expect(link?.subject).toBe('Confirm your new HamComms sign-in email');
    expect(link?.text).toMatch(/\/confirm-email\?token=/);
    const notice = emailTo('parker@hamcomms.test');
    expect(notice?.subject).toBe('Your HamComms sign-in email is being changed');
    expect(notice?.text).toContain('new.address@hamcomms.test');
    expect(notice?.text).not.toMatch(/https?:\/\//);

    // Still the old address until the link is used.
    expect((await signIn(t.app, 'parker@hamcomms.test')).res.statusCode).toBe(200);
    // The token is stored only as a hash.
    const [row] = await t.db.select().from(emailChangeTokens);
    expect(row?.tokenHash).not.toBe(tokenFromEmail(link));
  });

  it('FR-7.5 the link changes the email once, ends sessions elsewhere, and is audited', async () => {
    const elsewhere = await signIn(t.app, user.email);
    await t.db.insert(passwordResetTokens).values({
      userId: user.id,
      tokenHash: 'old-reset-link',
      expiresAt: new Date(Date.now() + 3_600_000),
    });
    await ask('new@hamcomms.test');
    const token = tokenFromEmail(emailTo('new@hamcomms.test'));

    // Opened in the browser that's signed in: it stays signed in.
    const res = await confirm(token, asUser);
    expect(res.statusCode).toBe(200);
    expect(res.json().email).toBe('new@hamcomms.test');
    expect(res.json().user.email).toBe('new@hamcomms.test');
    expect((await call(asUser, 'GET', '/api/v1/auth/session')).json().user.id).toBe(user.id);
    expect((await call(elsewhere, 'GET', '/api/v1/auth/session')).json().user).toBeNull();

    expect((await signIn(t.app, 'new@hamcomms.test')).res.statusCode).toBe(200);
    const oldLogin = await call(null, 'POST', '/api/v1/auth/login', {
      email: 'parker@hamcomms.test',
      password: TEST_PASSWORD,
    });
    expect(oldLogin.statusCode).toBe(401);
    // Reset links sent to the old address stop working.
    expect(
      await t.db.select().from(passwordResetTokens).where(eq(passwordResetTokens.userId, user.id)),
    ).toEqual([]);
    const [entry] = await t.db.select().from(auditLog).where(eq(auditLog.entityId, user.id));
    expect(entry).toMatchObject({
      actorId: user.id,
      changes: { email: ['parker@hamcomms.test', 'new@hamcomms.test'] },
    });

    const twice = await confirm(token);
    expect(twice.statusCode).toBe(400);
    expect(twice.json().error.code).toBe('EMAIL_CHANGE_LINK_INVALID');
  });

  it('FR-7.5 a link opened while signed out confirms without signing in', async () => {
    await ask('new@hamcomms.test');
    const res = await confirm(tokenFromEmail(emailTo('new@hamcomms.test')));
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ email: 'new@hamcomms.test', user: null });
    expect((await call(asUser, 'GET', '/api/v1/auth/session')).json().user).toBeNull();
  });

  it('FR-7.5 a link stops working when replaced, cancelled, expired, or the email changed meanwhile', async () => {
    await ask('first@hamcomms.test');
    const first = tokenFromEmail(emailTo('first@hamcomms.test'));
    await ask('second@hamcomms.test');
    expect((await confirm(first)).statusCode).toBe(400);

    const second = tokenFromEmail(emailTo('second@hamcomms.test'));
    expect((await call(asUser, 'DELETE', '/api/v1/auth/email-change')).json().pending).toBeNull();
    expect((await confirm(second)).statusCode).toBe(400);

    await ask('third@hamcomms.test');
    const third = tokenFromEmail(emailTo('third@hamcomms.test'));
    await t.db.update(emailChangeTokens).set({ expiresAt: new Date(Date.now() - 1000) });
    expect((await confirm(third)).statusCode).toBe(400);

    // An Administrator changed the address after the request.
    await ask('fourth@hamcomms.test');
    const fourth = tokenFromEmail(emailTo('fourth@hamcomms.test'));
    const admin = await createUser(t.db, { isAdmin: true });
    const asAdmin = await signIn(t.app, admin.email);
    await call(asAdmin, 'PATCH', `/api/v1/operators/${user.id}`, {
      email: 'admin-set@hamcomms.test',
    });
    expect((await confirm(fourth)).statusCode).toBe(400);
  });

  it('FR-7.5 refuses if another account took the address before the link was used', async () => {
    await ask('wanted@hamcomms.test');
    const token = tokenFromEmail(emailTo('wanted@hamcomms.test'));
    await createUser(t.db, { email: 'wanted@hamcomms.test' });
    const res = await confirm(token);
    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe('EMAIL_TAKEN');
  });
});
