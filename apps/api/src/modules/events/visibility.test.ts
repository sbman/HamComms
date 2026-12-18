import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  createEvent,
  createStation,
  createTestApp,
  createUser,
  OTHER_EVENT_TYPE,
  resetDatabase,
  signIn,
  tokenFromEmail,
  type SignedIn,
  type TestContext,
} from '../../../test/helpers.ts';
import {
  eventTypes,
  organizationSettings,
  users,
  type Event,
  type User,
} from '../../db/schema/index.ts';

describe('who sees an event: Draft, Public, Invite only and invitations (FR-4.3, FR-4.18–FR-4.22)', () => {
  let t: TestContext;
  let owner: User;
  let asOwner: SignedIn;
  let parker: User;
  let asParker: SignedIn;
  let asQuinn: SignedIn;
  let event: Event;

  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(async () => t.close());
  beforeEach(async () => {
    await resetDatabase();
    t.emails.length = 0;
    // An account old enough to invite people who aren't members yet (FR-3.12).
    owner = await createUser(t.db, {
      isEventAdmin: true,
      fullName: 'Ellis Eventadmin',
      createdAt: new Date(Date.now() - 30 * 86_400_000),
    });
    asOwner = await signIn(t.app, owner.email);
    parker = await createUser(t.db, { fullName: 'Parker Operator', callsign: 'N2OPA' });
    asParker = await signIn(t.app, parker.email);
    asQuinn = await signIn(t.app, (await createUser(t.db, { fullName: 'Quinn' })).email);
    event = await createEvent(t.db, 'Coastal Exercise', owner.id, {
      visibility: 'invite',
      status: 'open',
    });
    await createStation(t.db, event.id);
  });

  const call = (
    as: SignedIn,
    method: 'GET' | 'POST' | 'PUT' | 'DELETE',
    url: string,
    payload?: object,
  ) => t.app.inject({ method, url: `/api/v1${url}`, headers: as.headers, payload });
  const names = async (as: SignedIn) =>
    (await call(as, 'GET', '/events')).json().events.map((e: { name: string }) => e.name);
  const askToWork = (as: SignedIn) =>
    call(as, 'PUT', `/events/${event.id}/my-request`, {
      availability: 'available',
      availableFrom: null,
      availableUntil: null,
      stationIds: [],
      anyStation: true,
      gearItemIds: [],
      notes: null,
    });

  it('FR-4.18 an Invite only event is hidden from operators who aren’t invited', async () => {
    expect(await names(asParker)).toEqual([]);
    expect((await call(asParker, 'GET', `/events/${event.id}`)).statusCode).toBe(404);
    expect((await askToWork(asParker)).statusCode).toBe(404);
    expect(await names(asOwner)).toEqual(['Coastal Exercise']);
  });

  it('FR-4.20 FR-4.21 an invited member sees it, marked Invited, and can ask to work it', async () => {
    const res = await call(asOwner, 'POST', `/events/${event.id}/invitations`, {
      people: ['n2opa'],
    });
    expect(res.statusCode).toBe(201);
    expect(res.json()).toEqual({ members: 1, newPeople: 0 });
    expect(t.emails.at(-1)).toMatchObject({ to: parker.email });
    expect(t.emails.at(-1)!.subject).toContain('Coastal Exercise');

    const [listed] = (await call(asParker, 'GET', '/events')).json().events;
    expect(listed).toMatchObject({ name: 'Coastal Exercise', invited: true, visibility: 'invite' });
    expect(await names(asQuinn)).toEqual([]);
    expect((await askToWork(asParker)).statusCode).toBe(200);

    const list = (await call(asOwner, 'GET', `/events/${event.id}/invitations`)).json().invitations;
    expect(list).toEqual([
      expect.objectContaining({
        status: 'requested',
        person: expect.objectContaining({ fullName: 'Parker Operator' }),
        invitedBy: 'Ellis Eventadmin',
      }),
    ]);
  });

  it('FR-4.20 invites a new person by email: their HamComms invitation also invites them to the event', async () => {
    const res = await call(asOwner, 'POST', `/events/${event.id}/invitations`, {
      people: ['newcomer@example.org'],
    });
    expect(res.json()).toEqual({ members: 0, newPeople: 1 });
    const email = t.emails.at(-1)!;
    expect(email.to).toBe('newcomer@example.org');
    expect(email.text).toContain('Coastal Exercise');
    let list = (await call(asOwner, 'GET', `/events/${event.id}/invitations`)).json().invitations;
    expect(list).toEqual([expect.objectContaining({ newMember: true, status: 'invited' })]);

    const token = tokenFromEmail(email);
    const accepted = await t.app.inject({
      method: 'POST',
      url: '/api/v1/invitations/accept',
      payload: {
        token,
        termsVersion: 1,
        password: 'a-good-long-password',
        fullName: 'Nova Newcomer',
        callsign: 'N9NEW',
        mobilePhone: '(555) 010-0177',
        contactSharing: false,
        tshirtSize: 'M',
      },
    });
    expect(accepted.statusCode).toBe(201);
    const asNova = await signIn(t.app, 'newcomer@example.org', 'a-good-long-password');
    expect(await names(asNova)).toEqual(['Coastal Exercise']);
    list = (await call(asOwner, 'GET', `/events/${event.id}/invitations`)).json().invitations;
    expect(list[0]).toMatchObject({ newMember: false, person: { callsign: 'N9NEW' } });
  });

  it('FR-4.20 explains which lines can’t be invited, and sends nothing', async () => {
    const organizer = await createUser(t.db, { kind: 'organizer', email: 'org@example.org' });
    const res = await call(asOwner, 'POST', `/events/${event.id}/invitations`, {
      people: ['N2OPA', 'N0NONE', 'not an address', organizer.email, owner.email],
    });
    expect(res.statusCode).toBe(400);
    expect(Object.keys(res.json().error.fields)).toEqual([
      'people.1',
      'people.2',
      'people.3',
      'people.4',
    ]);
    expect(t.emails).toEqual([]);
  });

  it('FR-4.20 FR-3.12 new people: only from accounts old enough, within the weekly limit', async () => {
    // The settings row is created on first use; make it now with a small limit.
    await t.db
      .insert(organizationSettings)
      .values({ eventInvitationsPerWeek: 2 })
      .onConflictDoUpdate({
        target: organizationSettings.singleton,
        set: { eventInvitationsPerWeek: 2 },
      });
    const tooMany = await call(asOwner, 'POST', `/events/${event.id}/invitations`, {
      people: ['a@example.org', 'b@example.org', 'c@example.org'],
    });
    expect(tooMany.statusCode).toBe(429);
    expect(tooMany.json().error.message).toContain('2 left');

    const fresh = await createUser(t.db, { isEventAdmin: true });
    const theirs = await createEvent(t.db, 'Fresh Event', fresh.id);
    const asFresh = await signIn(t.app, fresh.email);
    const young = await call(asFresh, 'POST', `/events/${theirs.id}/invitations`, {
      people: ['d@example.org'],
    });
    expect(young.statusCode).toBe(403);
    expect(young.json().error.code).toBe('ACCOUNT_TOO_NEW');
    // Members can be invited at once.
    expect(
      (await call(asFresh, 'POST', `/events/${theirs.id}/invitations`, { people: ['N2OPA'] }))
        .statusCode,
    ).toBe(201);
  });

  it('FR-4.20 FR-4.21 an invitation can be withdrawn while unanswered, or declined', async () => {
    await call(asOwner, 'POST', `/events/${event.id}/invitations`, { people: ['N2OPA'] });
    const [invitation] = (await call(asOwner, 'GET', `/events/${event.id}/invitations`)).json()
      .invitations;
    expect(
      (await call(asOwner, 'DELETE', `/events/${event.id}/invitations/${invitation.id}`))
        .statusCode,
    ).toBe(200);
    expect(await names(asParker)).toEqual([]);

    await call(asOwner, 'POST', `/events/${event.id}/invitations`, { people: ['N2OPA'] });
    expect(
      (await call(asParker, 'POST', `/events/${event.id}/invitation/decline`)).statusCode,
    ).toBe(200);
    expect(await names(asParker)).toEqual([]);
    const statuses = (await call(asOwner, 'GET', `/events/${event.id}/invitations`))
      .json()
      .invitations.map((i: { status: string }) => i.status);
    expect(statuses).toEqual(['withdrawn', 'declined']);
  });

  it('FR-4.22 narrowing a Public event keeps it for those who already asked to work it', async () => {
    const open = await createEvent(t.db, 'Harvest Ride', owner.id, { status: 'open' });
    await createStation(t.db, open.id);
    await call(asParker, 'PUT', `/events/${open.id}/my-request`, {
      availability: 'available',
      availableFrom: null,
      availableUntil: null,
      stationIds: [],
      anyStation: true,
      gearItemIds: [],
      notes: null,
    });
    const detail = (await call(asOwner, 'GET', `/events/${open.id}`)).json().event;
    const change = await call(asOwner, 'PUT', `/events/${open.id}`, {
      name: detail.name,
      eventTypeId: detail.eventTypeId,
      startDate: detail.startDate,
      endDate: detail.endDate,
      timeZone: detail.timeZone,
      venue: null,
      trackingMethod: null,
      status: 'open',
      visibility: 'invite',
    });
    expect(change.statusCode).toBe(200);
    expect(await names(asParker)).toEqual(['Harvest Ride']);
    expect(await names(asQuinn)).toEqual([]);
  });

  it('FR-4.3 a Draft is seen only by its managers, even by invited operators', async () => {
    const draft = await createEvent(t.db, 'Spring Parade', owner.id, { status: 'draft' });
    await call(asOwner, 'POST', `/events/${draft.id}/invitations`, { people: ['N2OPA'] });
    expect(await names(asParker)).toEqual([]);
    expect(await names(asOwner)).toContain('Spring Parade');
  });

  it('TR-5.21 report lists leave out reports of events the reader can’t see', async () => {
    const options = (await call(asQuinn, 'GET', '/reports/filters')).json();
    expect(options.events).toEqual([]);
  });
});

describe('event types, places and mobile stations (FR-4.13, FR-4.14, FR-5.11)', () => {
  let t: TestContext;
  let asAdmin: SignedIn;
  let asOwner: SignedIn;
  let ownerId: string;

  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(async () => t.close());
  beforeEach(async () => {
    await resetDatabase();
    asAdmin = await signIn(t.app, (await createUser(t.db, { isAdmin: true })).email);
    const owner = await createUser(t.db, { isEventAdmin: true });
    ownerId = owner.id;
    asOwner = await signIn(t.app, owner.email);
  });

  const call = (
    as: SignedIn,
    method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
    url: string,
    payload?: object,
  ) => t.app.inject({ method, url: `/api/v1${url}`, headers: as.headers, payload });

  it('FR-4.13 the seeded types; Administrators add, rename, reorder and retire them', async () => {
    const types = (await call(asOwner, 'GET', '/event-types')).json().types;
    expect(types.map((x: { name: string }) => x.name)).toEqual([
      'Foot race',
      'Bicycle ride',
      'Triathlon',
      'Parade',
      'Equestrian endurance ride',
      'Public-service event',
      'Emergency exercise',
      'Field day',
      'Other',
    ]);
    expect((await call(asOwner, 'POST', '/event-types', { name: 'Regatta' })).statusCode).toBe(403);
    const added = await call(asAdmin, 'POST', '/event-types', { name: 'Regatta' });
    expect(added.statusCode).toBe(201);
    expect((await call(asAdmin, 'POST', '/event-types', { name: 'regatta' })).statusCode).toBe(409);
    await call(asAdmin, 'PATCH', `/event-types/${added.json().id}`, { archived: true });
    const visible = (await call(asOwner, 'GET', '/event-types')).json().types;
    expect(visible.map((x: { name: string }) => x.name)).not.toContain('Regatta');
    const all = (await call(asAdmin, 'GET', '/event-types?all=true')).json().types;
    expect(all.find((x: { name: string }) => x.name === 'Regatta').archived).toBe(true);
    // A retired type can't be chosen for an event.
    const res = await call(asOwner, 'POST', '/events', {
      name: 'Lake Regatta',
      eventTypeId: added.json().id,
      startDate: '2027-07-04',
      endDate: '2027-07-04',
      timeZone: 'America/Denver',
      venue: null,
      trackingMethod: null,
      status: 'draft',
    });
    expect(res.json().error.fields).toHaveProperty('eventTypeId');
  });

  it('FR-4.3 FR-4.14 FR-4.18 FR-4.23 an event records its type, place, region and visibility', async () => {
    const [parade] = await t.db.select().from(eventTypes).where(eq(eventTypes.name, 'Parade'));
    const res = await call(asOwner, 'POST', '/events', {
      name: 'Harbour Lights Parade',
      eventTypeId: parade!.id,
      startDate: '2027-12-04',
      endDate: '2027-12-04',
      timeZone: 'America/Vancouver',
      venue: 'Harbour front',
      location: 'Waterfront Road, Vancouver',
      latitude: 49.29,
      longitude: -123.11,
      countryCode: 'ca',
      regionName: 'British Columbia',
      regionCode: 'ca-bc',
      county: 'Metro Vancouver',
      locality: 'Vancouver',
      geocoded: true,
      trackingMethod: null,
      status: 'draft',
      visibility: 'public',
      publicListing: false,
    });
    expect(res.statusCode).toBe(201);
    const detail = (await call(asOwner, 'GET', `/events/${res.json().id}`)).json().event;
    expect(detail).toMatchObject({
      eventTypeName: 'Parade',
      status: 'draft',
      countryCode: 'CA',
      regionName: 'British Columbia',
      regionCode: 'CA-BC',
      county: 'Metro Vancouver',
      locality: 'Vancouver',
      latitude: 49.29,
      geocoded: true,
      visibility: 'public',
      publicListing: false,
    });
    const half = await call(asOwner, 'POST', '/events', {
      name: 'Half a point',
      eventTypeId: OTHER_EVENT_TYPE,
      startDate: '2027-12-04',
      endDate: '2027-12-04',
      timeZone: 'UTC',
      venue: null,
      trackingMethod: null,
      status: 'draft',
      latitude: 49.29,
    });
    expect(half.json().error.fields).toHaveProperty('longitude');
  });

  it('FR-5.11 a mobile station describes its route instead of a fixed point', async () => {
    const [user] = await t.db.select().from(users).where(eq(users.id, ownerId));
    const event = await createEvent(t.db, 'Century Ride', user!.id);
    const station = {
      number: 9,
      name: 'Sag wagon',
      location: 'Follows the last riders along the whole course',
      latitude: null,
      longitude: null,
      opensAt: '2027-06-14T06:00',
      closesAt: '2027-06-14T14:00',
      slots: 2,
      notes: null,
      isNetControl: false,
      isMobile: true,
      requiredGear: [],
    };
    expect((await call(asOwner, 'POST', `/events/${event.id}/stations`, station)).statusCode).toBe(
      201,
    );
    const [listed] = (await call(asOwner, 'GET', `/events/${event.id}/stations`)).json().stations;
    expect(listed).toMatchObject({ isMobile: true, latitude: null });
    const pinned = await call(asOwner, 'POST', `/events/${event.id}/stations`, {
      ...station,
      number: 10,
      latitude: 39.5,
      longitude: -105.1,
    });
    expect(pinned.json().error.fields).toHaveProperty('latitude');
  });
});
