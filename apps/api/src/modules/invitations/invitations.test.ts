import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  createEvent,
  createTestApp,
  createUser,
  giveEventRole,
  resetDatabase,
  signIn,
  tokenFromEmail,
  type SignedIn,
  type TestContext,
} from '../../../test/helpers.ts';
import { invitations, eventRoles, users } from '../../db/schema/index.ts';

describe('invitations (FR-3)', () => {
  let t: TestContext;
  let admin: SignedIn;
  let adminId: string;

  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(async () => t.close());
  beforeEach(async () => {
    await resetDatabase();
    t.emails.length = 0;
    // Also an Event Administrator (FR-1.2), so they can invite Event Organizers to their own events.
    const adminUser = await createUser(t.db, {
      isAdmin: true,
      isEventAdmin: true,
      fullName: 'Avery Admin',
    });
    adminId = adminUser.id;
    admin = await signIn(t.app, adminUser.email);
  });

  const invite = (as: SignedIn, payload: object) =>
    t.app.inject({ method: 'POST', url: '/api/v1/invitations', headers: as.headers, payload });
  const lookup = (token: string) =>
    t.app.inject({ method: 'GET', url: `/api/v1/invitations/lookup?token=${token}` });
  const accept = (payload: object) =>
    t.app.inject({ method: 'POST', url: '/api/v1/invitations/accept', payload });

  const operatorDetails = {
    password: 'a-good-long-password',
    fullName: 'Parker Operator',
    callsign: 'n2opa',
    mobilePhone: '(555) 010-0101',
    contactSharing: true,
    tshirtSize: 'L',
  };

  it('FR-3.1 FR-3.3 an Administrator invites by email, and the link leads to sign-up', async () => {
    const res = await invite(admin, { emails: ['new.op@example.org'], role: 'operator' });

    expect(res.statusCode).toBe(201);
    expect(t.emails).toHaveLength(1);
    expect(t.emails[0]).toMatchObject({ to: 'new.op@example.org' });
    expect(t.emails[0]?.text).toContain('Avery Admin has invited you');

    const details = await lookup(tokenFromEmail(t.emails[0]));
    expect(details.json()).toMatchObject({ email: 'new.op@example.org', role: 'operator' });
  });

  it('FR-3.7 FR-3.8 accepting creates an active account, signs in, and uses the link up', async () => {
    await invite(admin, { emails: ['new.op@example.org'], role: 'operator' });
    const token = tokenFromEmail(t.emails[0]);

    const res = await accept({ token, ...operatorDetails });

    expect(res.statusCode).toBe(201);
    expect(res.json().user).toMatchObject({
      email: 'new.op@example.org',
      callsign: 'N2OPA', // FR-7.2: stored upper case
      contactSharing: true,
      kind: 'operator',
      isAdmin: false,
    });
    expect(res.cookies.map((c) => c.name)).toContain('hamcomms_session');
    expect((await lookup(token)).statusCode).toBe(404);
    expect((await accept({ token, ...operatorDetails })).statusCode).toBe(404);
  });

  it('FR-7.8 contact sharing is off unless the operator chooses it', async () => {
    await invite(admin, { emails: ['quiet@example.org'], role: 'operator' });
    const { contactSharing: _, ...withoutChoice } = operatorDetails;

    const res = await accept({ token: tokenFromEmail(t.emails[0]), ...withoutChoice });

    expect(res.json().user.contactSharing).toBe(false);
  });

  it('FR-3.7 FR-7.3 requires callsign, phone and T-shirt size from operators, but not from Event Organizers', async () => {
    const event = await createEvent(t.db, 'Test Event', adminId);
    await invite(admin, { emails: ['op@example.org'], role: 'operator' });
    await invite(admin, { emails: ['org@example.org'], role: 'organizer', eventIds: [event.id] });
    const [opToken, orgToken] = t.emails.map(tokenFromEmail);
    const base = { password: 'a-good-long-password', fullName: 'Someone Nice' };

    const operator = await accept({ token: opToken, ...base });
    const organizer = await accept({ token: orgToken, ...base });

    expect(operator.statusCode).toBe(400);
    expect(Object.keys(operator.json().error.fields)).toEqual([
      'callsign',
      'mobilePhone',
      'tshirtSize',
    ]);
    expect(organizer.statusCode).toBe(201);
    expect(organizer.json().user).toMatchObject({
      kind: 'organizer',
      callsign: null,
      organizerEventIds: [event.id],
    });
  });

  it('FR-7.3 the T-shirt size comes from the organization’s list, offered with the invitation', async () => {
    await invite(admin, { emails: ['new.op@example.org'], role: 'operator' });
    const token = tokenFromEmail(t.emails[0]);
    expect((await lookup(token)).json().tshirtSizes).toEqual([
      'XS',
      'S',
      'M',
      'L',
      'XL',
      '2XL',
      '3XL',
    ]);
    const odd = await accept({ token, ...operatorDetails, tshirtSize: 'Huge' });
    expect(odd.json().error.fields.tshirtSize).toBe('Choose a size from the list.');
    const ok = await accept({ token, ...operatorDetails });
    expect(ok.statusCode).toBe(201);
    const [row] = await t.db.select().from(users).where(eq(users.email, 'new.op@example.org'));
    expect(row?.tshirtSize).toBe('L');
  });

  it('TR-5.5 checks the new password on its own first screen, before the profile', async () => {
    await invite(admin, { emails: ['new.op@example.org'], role: 'operator' });
    const token = tokenFromEmail(t.emails[0]);
    const check = (password: string, withToken = token, email = 'new.op@example.org') =>
      t.app.inject({
        method: 'POST',
        url: '/api/v1/invitations/check-password',
        payload: { token: withToken, email, password },
      });
    expect((await check('a-good-long-password')).json()).toEqual({ ok: true });
    // The email is typed again (for password managers) and must be the invited one.
    expect((await check('a-good-long-password', token, ' New.Op@Example.org ')).statusCode).toBe(
      200,
    );
    const other = await check('a-good-long-password', token, 'someone.else@example.org');
    expect(other.statusCode).toBe(400);
    expect(other.json().error.code).toBe('EMAIL_MISMATCH');
    expect(other.json().error.fields.email).toBeDefined();
    const personal = await check('new.op-is-my-password');
    expect(personal.statusCode).toBe(400);
    expect(personal.json().error.fields.password).toContain('email address');
    expect((await check('short')).statusCode).toBe(400);
    expect((await check('a-good-long-password', 'not-a-token')).statusCode).toBe(404);
    // Checking doesn't use up the invitation.
    expect((await lookup(token)).statusCode).toBe(200);
  });

  it('FR-3.1 FR-1.16 can invite an Administrator, whose rights wait for two-step sign-in', async () => {
    await invite(admin, { emails: ['boss@example.org'], role: 'administrator' });
    const res = await accept({
      token: tokenFromEmail(t.emails[0]),
      ...operatorDetails,
      callsign: 'N5BOS',
    });

    expect(res.json().user).toMatchObject({ isAdmin: false, mfaSetupNeeded: true });
    const [boss] = await t.db.select().from(users).where(eq(users.email, 'boss@example.org'));
    expect(boss!.isAdmin).toBe(true);
  });

  it('FR-3.2 FR-1.19 an Administrator invites Event Organizers only to events they manage', async () => {
    const someoneElses = await createEvent(t.db, 'Someone Else’s');
    const res = await invite(admin, {
      emails: ['org@example.org'],
      role: 'organizer',
      eventIds: [someoneElses.id],
    });
    expect(res.statusCode).toBe(403);
  });

  it('FR-3.9 invites several people at once', async () => {
    const res = await invite(admin, {
      emails: ['a@example.org', 'b@example.org', 'c@example.org'],
      role: 'operator',
    });

    expect(res.json()).toEqual({ created: 3 });
    expect(t.emails.map((e) => e.to)).toEqual(['a@example.org', 'b@example.org', 'c@example.org']);
  });

  it('FR-3.5 rejects addresses that already have an account or an open invitation', async () => {
    const existing = await createUser(t.db);
    await invite(admin, { emails: ['pending@example.org'], role: 'operator' });

    const res = await invite(admin, {
      emails: [existing.email, 'pending@example.org', 'fine@example.org'],
      role: 'operator',
    });

    expect(res.statusCode).toBe(409);
    expect(Object.keys(res.json().error.fields)).toEqual(['emails.0', 'emails.1']);
    expect(await t.db.select().from(invitations)).toHaveLength(1); // nothing new created
  });

  it('FR-3.4 rejects expired links', async () => {
    await invite(admin, { emails: ['late@example.org'], role: 'operator' });
    await t.db.update(invitations).set({ expiresAt: new Date(Date.now() - 1000) });

    const res = await lookup(tokenFromEmail(t.emails[0]));

    expect(res.statusCode).toBe(404);
    expect(res.json().error.code).toBe('INVITATION_INVALID');
  });

  it('FR-3.6 resending invalidates the previous link', async () => {
    await invite(admin, { emails: ['again@example.org'], role: 'operator' });
    const [created] = await t.db.select().from(invitations);

    const res = await t.app.inject({
      method: 'POST',
      url: `/api/v1/invitations/${created!.id}/resend`,
      headers: admin.headers,
    });

    expect(res.statusCode).toBe(200);
    expect((await lookup(tokenFromEmail(t.emails[0]))).statusCode).toBe(404);
    expect((await lookup(tokenFromEmail(t.emails[1]))).statusCode).toBe(200);
  });

  it('FR-3.6 revoking stops the link working and shows in the list', async () => {
    await invite(admin, { emails: ['nope@example.org'], role: 'operator' });
    const [created] = await t.db.select().from(invitations);

    await t.app.inject({
      method: 'POST',
      url: `/api/v1/invitations/${created!.id}/revoke`,
      headers: admin.headers,
    });

    expect((await lookup(tokenFromEmail(t.emails[0]))).statusCode).toBe(404);
    const list = await t.app.inject({
      method: 'GET',
      url: '/api/v1/invitations',
      headers: admin.headers,
    });
    expect(list.json().invitations[0]).toMatchObject({
      email: 'nope@example.org',
      status: 'revoked',
    });
  });

  it('TR-5.6 stores only a hash of the invitation token', async () => {
    await invite(admin, { emails: ['hash@example.org'], role: 'operator' });
    const [row] = await t.db.select().from(invitations);

    expect(row?.tokenHash).not.toBe(tokenFromEmail(t.emails[0]));
  });

  it('rejects a callsign that is already registered', async () => {
    await createUser(t.db, { callsign: 'N2OPA' });
    await invite(admin, { emails: ['dupe@example.org'], role: 'operator' });

    const res = await accept({ token: tokenFromEmail(t.emails[0]), ...operatorDetails });

    expect(res.statusCode).toBe(409);
    expect(res.json().error.fields).toHaveProperty('callsign');
  });

  it('TR-5.5 rejects breached passwords when the breach check says so', async () => {
    const strict = await createTestApp({ breachCheck: async () => true });
    const adminUser = await createUser(strict.db, { isAdmin: true });
    const as = await signIn(strict.app, adminUser.email);
    await strict.app.inject({
      method: 'POST',
      url: '/api/v1/invitations',
      headers: as.headers,
      payload: { emails: ['pwned@example.org'], role: 'operator' },
    });

    const res = await strict.app.inject({
      method: 'POST',
      url: '/api/v1/invitations/accept',
      payload: { token: tokenFromEmail(strict.emails[0]), ...operatorDetails },
    });

    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('WEAK_PASSWORD');
    await strict.close();
  });

  describe('Event Coordinators (FR-3.10, FR-3.11)', () => {
    it('invite Event Organizers for events they coordinate, and see only their own invitations', async () => {
      const event = await createEvent(t.db, 'Coordinated Event');
      const coordinatorUser = await createUser(t.db);
      await giveEventRole(t.db, coordinatorUser.id, event.id, 'coordinator');
      const coordinator = await signIn(t.app, coordinatorUser.email);
      await invite(admin, { emails: ['admins-own@example.org'], role: 'operator' });

      const res = await invite(coordinator, {
        emails: ['organizer@example.org'],
        role: 'organizer',
        eventIds: [event.id],
      });

      expect(res.statusCode).toBe(201);
      const list = await t.app.inject({
        method: 'GET',
        url: '/api/v1/invitations',
        headers: coordinator.headers,
      });
      expect(list.json().invitations.map((i: { email: string }) => i.email)).toEqual([
        'organizer@example.org',
      ]);
    });

    it('cannot invite other roles, or Organizers for other events', async () => {
      const mine = await createEvent(t.db, 'Mine');
      const other = await createEvent(t.db, 'Not Mine');
      const coordinatorUser = await createUser(t.db);
      await giveEventRole(t.db, coordinatorUser.id, mine.id, 'coordinator');
      const coordinator = await signIn(t.app, coordinatorUser.email);

      expect(
        (await invite(coordinator, { emails: ['x@example.org'], role: 'operator' })).statusCode,
      ).toBe(403);
      expect(
        (
          await invite(coordinator, {
            emails: ['y@example.org'],
            role: 'organizer',
            eventIds: [other.id],
          })
        ).statusCode,
      ).toBe(403);
    });
  });

  it('operators without a coordinator role cannot invite or list invitations', async () => {
    const operator = await signIn(t.app, (await createUser(t.db)).email);

    expect(
      (await invite(operator, { emails: ['z@example.org'], role: 'operator' })).statusCode,
    ).toBe(403);
    expect(
      (await t.app.inject({ method: 'GET', url: '/api/v1/invitations', headers: operator.headers }))
        .statusCode,
    ).toBe(403);
  });

  it('FR-3.2 links an accepted Event Organizer to the invitation events', async () => {
    const event = await createEvent(t.db, 'Test Event', adminId);
    await invite(admin, { emails: ['org@example.org'], role: 'organizer', eventIds: [event.id] });

    const res = await accept({
      token: tokenFromEmail(t.emails[0]),
      password: 'a-good-long-password',
      fullName: 'Oakley Organizer',
    });

    const [user] = await t.db.select().from(users).where(eq(users.email, 'org@example.org'));
    const roles = await t.db.select().from(eventRoles).where(eq(eventRoles.userId, user!.id));
    expect(res.statusCode).toBe(201);
    expect(roles).toMatchObject([{ eventId: event.id, role: 'organizer' }]);
  });
});
