import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  createTestApp,
  createUser,
  resetDatabase,
  signIn,
  type SignedIn,
  type TestContext,
} from '../../../test/helpers.ts';

describe('profiles (FR-7)', () => {
  let t: TestContext;

  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(async () => t.close());
  beforeEach(resetDatabase);

  const get = (as: SignedIn) =>
    t.app.inject({ method: 'GET', url: '/api/v1/profile', headers: as.headers });
  const patch = (as: SignedIn, payload: object) =>
    t.app.inject({ method: 'PATCH', url: '/api/v1/profile', headers: as.headers, payload });

  it('FR-7.5 operators view and edit their own profile', async () => {
    const user = await createUser(t.db, { callsign: 'N2OPA' });
    const me = await signIn(t.app, user.email);

    const res = await patch(me, {
      fullName: 'Parker Operator',
      callsign: 'n2opb',
      mobilePhone: '(555) 010-0101',
      secondaryPhone: '',
      mailingAddress: '12 Ridge Road\nSomewhere',
      tshirtSize: 'XL',
      licenseClass: 'General',
      emergencyContactName: 'Pat Operator',
      emergencyContactPhone: '(555) 010-0150',
    });

    expect(res.statusCode).toBe(200);
    expect(res.json().profile).toMatchObject({
      fullName: 'Parker Operator',
      callsign: 'N2OPB', // FR-7.2 upper case
      secondaryPhone: null, // empty means "not set"
      mailingAddress: '12 Ridge Road\nSomewhere',
      tshirtSize: 'XL',
      licenseClass: 'General',
    });
    expect((await get(me)).json().profile.emergencyContactName).toBe('Pat Operator');
  });

  it('FR-7.9 the contact-sharing choice can be changed at any time', async () => {
    const me = await signIn(t.app, (await createUser(t.db, { contactSharing: false })).email);

    expect((await patch(me, { contactSharing: true })).json().profile.contactSharing).toBe(true);
    const session = await t.app.inject({
      method: 'GET',
      url: '/api/v1/auth/session',
      headers: me.headers,
    });
    expect(session.json().user.contactSharing).toBe(true);
  });

  it('saves the theme preference so it follows the user to other devices', async () => {
    const me = await signIn(t.app, (await createUser(t.db)).email);

    await patch(me, { themePreference: 'light' });

    const session = await t.app.inject({
      method: 'GET',
      url: '/api/v1/auth/session',
      headers: me.headers,
    });
    expect(session.json().user.themePreference).toBe('light');
  });

  it('FR-7.3 accepts only T-shirt sizes from the organization list', async () => {
    const me = await signIn(t.app, (await createUser(t.db)).email);

    const res = await patch(me, { tshirtSize: 'Huge' });

    expect(res.statusCode).toBe(400);
    expect(res.json().error.fields).toHaveProperty('tshirtSize');
  });

  it('FR-7.2 rejects a callsign another account uses', async () => {
    await createUser(t.db, { callsign: 'N9TAKEN' });
    const me = await signIn(t.app, (await createUser(t.db)).email);

    const res = await patch(me, { callsign: 'n9taken' });

    expect(res.statusCode).toBe(409);
    expect(res.json().error.fields).toHaveProperty('callsign');
  });

  it('does not let users change their own sign-in email', async () => {
    const user = await createUser(t.db);
    const me = await signIn(t.app, user.email);

    await patch(me, { email: 'someone.else@example.org' });

    expect((await get(me)).json().profile.email).toBe(user.email);
  });

  it('FR-1.8 FR-7.19 ignores operator-only fields for Event Organizers, but keeps a callsign', async () => {
    const me = await signIn(t.app, (await createUser(t.db, { kind: 'organizer' })).email);

    const res = await patch(me, {
      fullName: 'Oakley Organizer',
      callsign: 'n0pe',
      tshirtSize: 'M',
      mobilePhone: '(555) 010-0177',
    });

    expect(res.json().profile).toMatchObject({
      fullName: 'Oakley Organizer',
      callsign: 'N0PE',
      tshirtSize: null,
      mobilePhone: '(555) 010-0177',
    });
    // FR-7.19: an Event Organizer may remove it again.
    expect((await patch(me, { callsign: '' })).json().profile.callsign).toBeNull();
  });

  it('FR-7.19 FR-7.2 an Event Organizer’s callsign is unique; operators can’t remove theirs', async () => {
    await createUser(t.db, { callsign: 'N0TAKEN' });
    const organizer = await signIn(t.app, (await createUser(t.db, { kind: 'organizer' })).email);
    const taken = await patch(organizer, { callsign: 'N0TAKEN' });
    expect(taken.statusCode).toBe(409);
    expect(taken.json().error.fields).toHaveProperty('callsign');

    const operator = await signIn(t.app, (await createUser(t.db, { callsign: 'N0MINE' })).email);
    const cleared = await patch(operator, { callsign: '' });
    expect(cleared.statusCode).toBe(400);
    expect(cleared.json().error.fields).toHaveProperty('callsign');
  });

  it('validates phone numbers', async () => {
    const me = await signIn(t.app, (await createUser(t.db)).email);

    const res = await patch(me, { mobilePhone: 'call me maybe' });

    expect(res.statusCode).toBe(400);
    expect(res.json().error.fields).toHaveProperty('mobilePhone');
  });

  it('returns the organization’s T-shirt sizes for the profile form', async () => {
    const me = await signIn(t.app, (await createUser(t.db)).email);

    const res = await t.app.inject({ method: 'GET', url: '/api/v1/settings', headers: me.headers });

    expect(res.json().tshirtSizes).toEqual(['XS', 'S', 'M', 'L', 'XL', '2XL', '3XL']);
  });
});
