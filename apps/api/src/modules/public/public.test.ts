import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  createEvent,
  createStation,
  createTestApp,
  createUser,
  giveEventRole,
  resetDatabase,
  signIn,
  type SignedIn,
  type TestContext,
} from '../../../test/helpers.ts';
import {
  eventRequests,
  gearCategories,
  gearItems,
  groups,
  stationGear,
  type User,
} from '../../db/schema/index.ts';

const DENVER = { latitude: 39.74, longitude: -104.99 };
const PLACE = {
  ...DENVER,
  countryCode: 'US',
  regionName: 'Colorado',
  regionCode: 'US-CO',
  county: 'Denver County',
  locality: 'Denver',
};

/** FR-20.3: what must never reach a visitor. */
const FORBIDDEN_KEYS = [
  'id',
  'name',
  'startDate',
  'endDate',
  'venue',
  'location',
  'locality',
  'latitude',
  'longitude',
  'ownerId',
  'ownerGroup',
  'frequencies',
  'documentation',
  'contacts',
  'stations',
];

describe('public event summaries (FR-20.1–FR-20.5, TR-3.10)', () => {
  let t: TestContext;
  let ownerId: string;

  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(async () => t.close());
  beforeEach(async () => {
    await resetDatabase();
    ownerId = (await createUser(t.db, { isEventAdmin: true, fullName: 'Ellis Eventadmin' })).id;
  });

  const publicList = async (query = '') => {
    const res = await t.app.inject({ method: 'GET', url: `/api/v1/public/events?${query}` });
    expect(res.statusCode).toBe(200);
    return res.json().events as Record<string, unknown>[];
  };

  it('FR-20.2 FR-20.3 shows only the summary fields, never names, places or people', async () => {
    const event = await createEvent(t.db, 'Secret Ridge Marathon', ownerId, {
      ...PLACE,
      venue: 'Hidden Trailhead',
      location: '123 Forest Road',
      status: 'open',
      startDate: '2027-06-14',
      endDate: '2027-06-15',
    });
    const st = await createStation(t.db, event.id, { name: 'Lookout Point', slots: 3 });
    const generator = (
      await t.db.select().from(gearCategories).where(eq(gearCategories.name, 'Generator'))
    )[0]!;
    await t.db
      .insert(stationGear)
      .values({ stationId: st.id, categoryId: generator.id, quantity: 1 });

    const [summary, ...rest] = await publicList();
    expect(rest).toEqual([]);
    expect(summary).toEqual({
      key: 'e1',
      eventTypeName: 'Other',
      countryCode: 'US',
      regionName: 'Colorado',
      county: 'Denver County',
      month: '2027-06',
      days: 2,
      stationCount: 1,
      positions: 3,
      openPositions: 3,
      gearNeeded: ['Generator'],
      requestsOpen: true,
    });
    for (const key of FORBIDDEN_KEYS) expect(summary).not.toHaveProperty(key);
    const raw = JSON.stringify(summary);
    for (const secret of [
      'Secret Ridge',
      'Hidden Trailhead',
      'Forest Road',
      'Lookout Point',
      'Ellis',
      'Denver"', // the town (locality) is left out; the county stays
      '2027-06-14',
      event.id,
      '39.74',
    ])
      expect(raw).not.toContain(secret);
  });

  it('FR-4.23 lists only upcoming Public events kept on the public page, with an owner', async () => {
    await createEvent(t.db, 'Listed', ownerId, PLACE);
    await createEvent(t.db, 'Invite Only', ownerId, { ...PLACE, visibility: 'invite' });
    const group = (await t.db.insert(groups).values({ name: 'Club' }).returning())[0]!;
    await createEvent(t.db, 'Group Only', ownerId, {
      ...PLACE,
      visibility: 'group',
      visibleGroupId: group.id,
    });
    await createEvent(t.db, 'Unlisted', ownerId, { ...PLACE, publicListing: false });
    await createEvent(t.db, 'Draft', ownerId, { ...PLACE, status: 'draft' });
    await createEvent(t.db, 'Cancelled', ownerId, { ...PLACE, status: 'cancelled' });
    await createEvent(t.db, 'Past', ownerId, {
      ...PLACE,
      startDate: '2020-01-01',
      endDate: '2020-01-01',
    });
    await createEvent(t.db, 'Ownerless', null, PLACE);
    await createEvent(t.db, 'Suspended', ownerId, {
      ...PLACE,
      suspendedAt: new Date(),
      suspensionReason: 'Under review',
    });
    await createEvent(t.db, 'Archived', ownerId, { ...PLACE, archivedAt: new Date() });
    const list = await publicList();
    expect(list).toHaveLength(1);
  });

  it('FR-20.4 filters by region, event type and gear', async () => {
    await createEvent(t.db, 'Colorado', ownerId, PLACE);
    await createEvent(t.db, 'Canada', ownerId, {
      countryCode: 'CA',
      regionName: 'British Columbia',
      county: 'Metro Vancouver',
    });
    expect(await publicList('region=british')).toEqual([
      expect.objectContaining({ countryCode: 'CA' }),
    ]);
    expect(await publicList('type=Other')).toHaveLength(2);
    expect(await publicList('type=Parade')).toHaveLength(0);
    expect(await publicList('gear=Generator')).toHaveLength(0);
  });

  it('FR-4.15 event managers preview the summary and see why it isn’t listed', async () => {
    const event = await createEvent(t.db, 'Preview Me', ownerId, {
      ...PLACE,
      publicListing: false,
    });
    const owner = await signIn(
      t.app,
      (await t.db.query.users.findFirst({ where: (u, { eq: e }) => e(u.id, ownerId) }))!.email,
    );
    const res = await t.app.inject({
      method: 'GET',
      url: `/api/v1/events/${event.id}/public-summary`,
      headers: owner.headers,
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({
      listed: false,
      reason: 'You chose to keep this event off the public page.',
      summary: { county: 'Denver County', month: '2027-06' },
    });
    expect(res.json().summary).not.toHaveProperty('name');

    const operator = await signIn(t.app, (await createUser(t.db)).email);
    const denied = await t.app.inject({
      method: 'GET',
      url: `/api/v1/events/${event.id}/public-summary`,
      headers: operator.headers,
    });
    expect(denied.statusCode).toBe(403);
  });
});

describe('operator search (FR-8.5, FR-7.13)', () => {
  let t: TestContext;
  let owner: User;
  let asOwner: SignedIn;
  let eventId: string;
  let generatorId: string;

  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(async () => t.close());
  beforeEach(async () => {
    await resetDatabase();
    owner = await createUser(t.db, { isEventAdmin: true });
    asOwner = await signIn(t.app, owner.email);
    eventId = (await createEvent(t.db, 'Denver Parade', owner.id, PLACE)).id;
    generatorId = (
      await t.db.select().from(gearCategories).where(eq(gearCategories.name, 'Generator'))
    )[0]!.id;
  });

  const operator = (name: string, lat: number, lng: number, optIn: boolean) =>
    createUser(t.db, {
      fullName: name,
      mobilePhone: '(555) 010-0123',
      homeLabel: 'Somewhere private',
      homeLatitude: lat,
      homeLongitude: lng,
      homeCountryCode: 'US',
      homeRegionName: 'Colorado',
      homeCounty: 'Jefferson County',
      operatorSearchOptIn: optIn,
    });
  const find = (query: string, as = asOwner) =>
    t.app.inject({ method: 'GET', url: `/api/v1/operators/search?${query}`, headers: as.headers });

  it('FR-7.13 FR-8.5 finds only opted-in operators within the distance, without contact details or home', async () => {
    const golden = await operator('Golden Opted In', 39.76, -105.22, true);
    await operator('Golden Not Opted In', 39.76, -105.22, false);
    await operator('Far Away', 39.06, -108.55, true);
    const res = await find(`eventId=${eventId}&within=80`);
    expect(res.statusCode).toBe(200);
    const [found, ...rest] = res.json().operators;
    expect(rest).toEqual([]);
    expect(found).toMatchObject({
      userId: golden.id,
      fullName: 'Golden Opted In',
      county: 'Jefferson County',
      involved: false,
    });
    const raw = JSON.stringify(found);
    for (const secret of [golden.email, '(555) 010-0123', 'Somewhere private', '39.76', '-105.22'])
      expect(raw).not.toContain(secret);
  });

  it('FR-8.5 filters by gear, and marks operators already involved', async () => {
    const withGen = await operator('Has Generator', 39.76, -105.22, true);
    await operator('No Generator', 39.75, -105.2, true);
    await t.db.insert(gearItems).values({ userId: withGen.id, categoryId: generatorId });
    await t.db
      .insert(eventRequests)
      .values({ eventId, userId: withGen.id, availability: 'available' });
    const res = await find(`eventId=${eventId}&categoryId=${generatorId}`);
    expect(res.json().operators).toEqual([
      expect.objectContaining({ fullName: 'Has Generator', gear: ['Generator'], involved: true }),
    ]);
  });

  it('only the event’s Event Administrators search, and the event needs a point', async () => {
    const coordinator = await createUser(t.db);
    await giveEventRole(t.db, coordinator.id, eventId, 'coordinator');
    expect(
      (await find(`eventId=${eventId}`, await signIn(t.app, coordinator.email))).statusCode,
    ).toBe(403);
    const placeless = await createEvent(t.db, 'Nowhere', owner.id);
    asOwner = await signIn(t.app, owner.email);
    const res = await find(`eventId=${placeless.id}`);
    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe('EVENT_NO_POINT');
  });

  it('FR-8.5 inviting someone found never shows their address to the manager', async () => {
    const found = await operator('Golden Opted In', 39.76, -105.22, true);
    const sent = await t.app.inject({
      method: 'POST',
      url: `/api/v1/events/${eventId}/invitations`,
      headers: asOwner.headers,
      payload: { people: [found.callsign] },
    });
    expect(sent.statusCode).toBe(201);
    const list = await t.app.inject({
      method: 'GET',
      url: `/api/v1/events/${eventId}/invitations`,
      headers: asOwner.headers,
    });
    expect(list.json().invitations).toEqual([
      expect.objectContaining({ email: null, person: expect.objectContaining({ id: found.id }) }),
    ]);
    expect(JSON.stringify(list.json())).not.toContain(found.email);
  });
});
