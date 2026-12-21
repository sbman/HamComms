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
  assignments,
  eventInvitations,
  eventRequests,
  gearCategories,
  gearItems,
  groupMembers,
  groups,
  stationGear,
  users,
  type User,
} from '../../db/schema/index.ts';

// Places in Colorado: Golden is about 20 km from Denver; Grand Junction about 340 km.
const GOLDEN = { latitude: 39.76, longitude: -105.22 };
const DENVER = { latitude: 39.74, longitude: -104.99 };
const GRAND_JUNCTION = { latitude: 39.06, longitude: -108.55 };
const COLORADO = { countryCode: 'US', regionName: 'Colorado', regionCode: 'US-CO' };

describe('finding events (FR-19.1–FR-19.3, TR-4.12)', () => {
  let t: TestContext;
  let me: User;
  let asMe: SignedIn;
  let ownerId: string;

  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(async () => t.close());
  beforeEach(async () => {
    await resetDatabase();
    me = await createUser(t.db, {
      fullName: 'Parker Operator',
      homeLabel: 'Golden, Colorado',
      homeLatitude: GOLDEN.latitude,
      homeLongitude: GOLDEN.longitude,
    });
    asMe = await signIn(t.app, me.email);
    ownerId = (await createUser(t.db, { isEventAdmin: true })).id;
  });

  const search = async (query = '', as = asMe) => {
    const res = await t.app.inject({
      method: 'GET',
      url: `/api/v1/events?${query}`,
      headers: as.headers,
    });
    expect(res.statusCode).toBe(200);
    return res.json() as {
      events: {
        name: string;
        distanceKm: number | null;
        openPositions: number;
        gearNeeded: string[];
      }[];
      origin: string | null;
    };
  };
  const names = async (query = '', as = asMe) =>
    (await search(query, as)).events.map((e) => e.name);
  const category = async (name: string) =>
    (await t.db.select().from(gearCategories).where(eq(gearCategories.name, name)))[0]!;

  it('FR-19.1 TR-4.12 finds events within a distance of home or a chosen place, with distances', async () => {
    await createEvent(t.db, 'Denver Parade', ownerId, { ...DENVER, ...COLORADO });
    await createEvent(t.db, 'Mesa Ride', ownerId, { ...GRAND_JUNCTION, ...COLORADO });
    await createEvent(t.db, 'No Place Yet', ownerId);

    const near = await search('near=home&within=80');
    expect(near.origin).toBe('home');
    expect(near.events.map((e) => e.name)).toEqual(['Denver Parade']);
    expect(near.events[0]!.distanceKm).toBeGreaterThan(15);
    expect(near.events[0]!.distanceKm).toBeLessThan(25);

    // A place they looked up instead of home.
    expect(
      await names(`near=${GRAND_JUNCTION.latitude},${GRAND_JUNCTION.longitude}&within=50`),
    ).toEqual(['Mesa Ride']);

    // Without a distance limit, everything is listed; by distance, unknown places last.
    expect(await names('near=home&sort=distance')).toEqual([
      'Denver Parade',
      'Mesa Ride',
      'No Place Yet',
    ]);
  });

  it('FR-19.1 without a home location, distances aren’t measured', async () => {
    const homeless = await signIn(t.app, (await createUser(t.db)).email);
    await createEvent(t.db, 'Denver Parade', ownerId, { ...DENVER, ...COLORADO });
    const res = await search('near=home&within=80', homeless);
    expect(res.origin).toBeNull();
    expect(res.events.map((e) => e.name)).toEqual(['Denver Parade']);
  });

  it('FR-19.1 filters by region, dates, type, group and whether requests are open', async () => {
    const group = (
      await t.db.insert(groups).values({ name: 'Front Range Volunteers' }).returning()
    )[0]!;
    await createEvent(t.db, 'Jefferson Open', ownerId, {
      ...COLORADO,
      county: 'Jefferson County',
      status: 'open',
      startDate: '2027-05-01',
      endDate: '2027-05-01',
    });
    await createEvent(t.db, 'Group Ride', null, {
      ownerGroupId: group.id,
      countryCode: 'CA',
      regionName: 'British Columbia',
      startDate: '2027-08-01',
      endDate: '2027-08-02',
    });
    expect(await names('region=jefferson')).toEqual(['Jefferson Open']);
    expect(await names('region=CA')).toEqual(['Group Ride']);
    expect(await names('from=2027-07-01')).toEqual(['Group Ride']);
    expect(await names('to=2027-06-01')).toEqual(['Jefferson Open']);
    expect(await names('open=true')).toEqual(['Jefferson Open']);
    expect(await names(`groupId=${group.id}`)).toEqual(['Group Ride']);
  });

  it('FR-19.1 FR-19.2 gear needed, and "matches my gear"', async () => {
    const generator = await category('Generator');
    const antenna = await category('Antenna');
    const needsGenerator = await createEvent(t.db, 'Needs Generator', ownerId);
    const needsAntenna = await createEvent(t.db, 'Needs Antenna', ownerId);
    await createEvent(t.db, 'Needs Nothing', ownerId);
    for (const [event, cat] of [
      [needsGenerator, generator],
      [needsAntenna, antenna],
    ] as const) {
      const st = await createStation(t.db, event.id);
      await t.db.insert(stationGear).values({ stationId: st.id, categoryId: cat.id, quantity: 1 });
    }
    await t.db.insert(gearItems).values({ userId: me.id, categoryId: generator.id });

    const all = await search();
    expect(all.events.find((e) => e.name === 'Needs Generator')!.gearNeeded).toEqual(['Generator']);
    expect(await names(`gear=${antenna.id}`)).toEqual(['Needs Antenna']);
    expect(await names('myGear=true')).toEqual(['Needs Generator']);
  });

  it('FR-19.2 operators still needed are counted over time, not by head count', async () => {
    const event = await createEvent(t.db, 'Shifts', ownerId);
    // Two slots, 12:00–20:00. One operator all day, one only the morning:
    // in the afternoon one more is still needed.
    const st = await createStation(t.db, event.id, { slots: 2 });
    const [a, b] = [await createUser(t.db), await createUser(t.db)];
    await t.db.insert(assignments).values([
      {
        eventId: event.id,
        stationId: st.id,
        userId: a.id,
        startsAt: new Date('2027-06-14T12:00:00Z'),
        endsAt: new Date('2027-06-14T20:00:00Z'),
      },
      {
        eventId: event.id,
        stationId: st.id,
        userId: b.id,
        startsAt: new Date('2027-06-14T12:00:00Z'),
        endsAt: new Date('2027-06-14T16:00:00Z'),
      },
    ]);
    const empty = await createEvent(t.db, 'Empty', ownerId);
    await createStation(t.db, empty.id, { slots: 3 });
    const full = await createEvent(t.db, 'Full', ownerId);
    const fullStation = await createStation(t.db, full.id, { slots: 1 });
    await t.db.insert(assignments).values({
      eventId: full.id,
      stationId: fullStation.id,
      userId: a.id,
      startsAt: new Date('2027-06-14T12:00:00Z'),
      endsAt: new Date('2027-06-14T20:00:00Z'),
    });

    const res = await search();
    const open = Object.fromEntries(res.events.map((e) => [e.name, e.openPositions]));
    expect(open).toEqual({ Shifts: 1, Empty: 3, Full: 0 });
    expect(await names('needsOperators=true')).toEqual(['Empty', 'Shifts']);
  });

  it('TR-5.21 FR-4.23 search never returns events the member can’t see', async () => {
    await createEvent(t.db, 'Invite Only Nearby', ownerId, { ...DENVER, visibility: 'invite' });
    await createEvent(t.db, 'Draft Nearby', ownerId, { ...DENVER, status: 'draft' });
    const invited = await createEvent(t.db, 'Invited Nearby', ownerId, {
      ...DENVER,
      visibility: 'invite',
    });
    await t.db
      .insert(eventInvitations)
      .values({ eventId: invited.id, userId: me.id, email: me.email, invitedBy: ownerId });
    asMe = await signIn(t.app, me.email);
    expect(await names('near=home&within=80')).toEqual(['Invited Nearby']);
  });

  it('FR-19.3 the starting view puts my groups’ events first, then the nearest', async () => {
    const group = (await t.db.insert(groups).values({ name: 'My Club' }).returning())[0]!;
    await t.db.insert(groupMembers).values({ groupId: group.id, userId: me.id });
    asMe = await signIn(t.app, me.email);
    await createEvent(t.db, 'Near Stranger', ownerId, { ...DENVER });
    await createEvent(t.db, 'Far Mine', null, { ...GRAND_JUNCTION, ownerGroupId: group.id });
    await createEvent(t.db, 'Far Stranger', ownerId, {
      ...GRAND_JUNCTION,
      startDate: '2027-01-01',
      endDate: '2027-01-01',
    });
    expect(await names('near=home&sort=mine')).toEqual([
      'Far Mine',
      'Near Stranger',
      'Far Stranger',
    ]);
    // Then events open for requests, before nearer ones that aren't.
    await createEvent(t.db, 'Far Open', ownerId, { ...GRAND_JUNCTION, status: 'open' });
    expect(await names('near=home&sort=mine')).toEqual([
      'Far Mine',
      'Far Open',
      'Near Stranger',
      'Far Stranger',
    ]);
  });

  it('FR-19.6 mine=true lists only my own events, each saying how, and never hidden ones', async () => {
    const managed = await createEvent(t.db, 'Coordinated', ownerId, { status: 'open' });
    await giveEventRole(t.db, me.id, managed.id, 'coordinator');
    const worked = await createEvent(t.db, 'Assigned', ownerId, { status: 'open' });
    const station = await createStation(t.db, worked.id);
    await t.db.insert(assignments).values({
      eventId: worked.id,
      stationId: station.id,
      userId: me.id,
      startsAt: station.opensAt,
      endsAt: station.closesAt,
    });
    const asked = await createEvent(t.db, 'Asked', ownerId, { status: 'open' });
    await t.db
      .insert(eventRequests)
      .values({ eventId: asked.id, userId: me.id, availability: 'available' });
    const withdrawn = await createEvent(t.db, 'Withdrawn', ownerId, { status: 'open' });
    await t.db.insert(eventRequests).values({
      eventId: withdrawn.id,
      userId: me.id,
      availability: 'available',
      status: 'withdrawn',
    });
    const invited = await createEvent(t.db, 'Invited', ownerId, {
      status: 'open',
      visibility: 'invite',
    });
    await t.db
      .insert(eventInvitations)
      .values({ eventId: invited.id, userId: me.id, email: me.email, invitedBy: ownerId });
    await createEvent(t.db, 'Someone else’s', ownerId, { status: 'open' });
    // A Draft isn't seen by its operators, even when they asked to work it before.
    const draft = await createEvent(t.db, 'Draft', ownerId, { status: 'draft' });
    await t.db
      .insert(eventRequests)
      .values({ eventId: draft.id, userId: me.id, availability: 'available' });
    asMe = await signIn(t.app, me.email);

    const { events } = await search('mine=true');
    const byName = Object.fromEntries(events.map((e) => [e.name, e]));
    expect(Object.keys(byName).sort()).toEqual(['Asked', 'Assigned', 'Coordinated', 'Invited']);
    expect(byName.Assigned).toMatchObject({ assigned: true });
    expect(byName.Coordinated).toMatchObject({ myRoles: ['coordinator'], assigned: false });
    expect(byName.Invited).toMatchObject({ invited: true });
    expect(byName.Asked).toMatchObject({ myRequest: { status: 'pending' } });

    // Someone with no events of their own gets an empty list.
    const other = await createUser(t.db, { fullName: 'Quinn Operator' });
    expect((await search('mine=true', await signIn(t.app, other.email))).events).toEqual([]);
  });
});

describe('home location and preferences (FR-7.11–FR-7.13, NFR-2.11)', () => {
  let t: TestContext;

  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(async () => t.close());
  beforeEach(resetDatabase);

  it('TR-4.13 stores the home location rounded to about 1 km and never sends the point back', async () => {
    const user = await createUser(t.db);
    const as = await signIn(t.app, user.email);
    const res = await t.app.inject({
      method: 'PATCH',
      url: '/api/v1/profile',
      headers: as.headers,
      payload: {
        homeLocation: {
          label: 'Golden, Colorado, United States',
          latitude: 39.755543,
          longitude: -105.221093,
          countryCode: 'us',
          regionName: 'Colorado',
          county: 'Jefferson County',
        },
        distanceUnit: 'mi',
      },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().profile).toMatchObject({
      homeLocation: {
        label: 'Golden, Colorado, United States',
        countryCode: 'US',
        county: 'Jefferson County',
      },
      distanceUnit: 'mi',
      operatorSearchOptIn: false, // FR-7.13: off until they turn it on
    });
    expect(JSON.stringify(res.json())).not.toMatch(/39\.7|105\.2/);
    const [row] = await t.db.select().from(users).where(eq(users.id, user.id));
    expect(row).toMatchObject({ homeLatitude: 39.76, homeLongitude: -105.22 });

    await t.app.inject({
      method: 'PATCH',
      url: '/api/v1/profile',
      headers: as.headers,
      payload: { homeLocation: null },
    });
    const [cleared] = await t.db.select().from(users).where(eq(users.id, user.id));
    expect(cleared).toMatchObject({ homeLabel: null, homeLatitude: null });
  });

  it('FR-3.7 a home location can be looked up and given when accepting an invitation', async () => {
    const lookups: string[] = [];
    const t2 = await createTestApp({
      geocoder: {
        search: async (q: string) => {
          lookups.push(q);
          return [
            {
              label: 'Golden, Colorado, United States',
              latitude: 39.7555,
              longitude: -105.2211,
              countryCode: 'US',
              regionName: 'Colorado',
              regionCode: 'US-CO',
              county: 'Jefferson County',
              locality: 'Golden',
            },
          ];
        },
        reverse: async () => null,
      } as never,
    });
    try {
      const admin = await signIn(t2.app, (await createUser(t2.db, { isAdmin: true })).email);
      await t2.app.inject({
        method: 'POST',
        url: '/api/v1/invitations',
        headers: admin.headers,
        payload: { emails: ['new@example.org'], role: 'operator' },
      });
      const token = t2.emails.at(-1)!.text.match(/token=([\w-]+)/)![1]!;
      const bad = await t2.app.inject({
        method: 'POST',
        url: '/api/v1/places/lookup-for-invitation',
        payload: { token: 'nope', query: 'Golden' },
      });
      expect(bad.statusCode).toBe(404);
      const found = await t2.app.inject({
        method: 'POST',
        url: '/api/v1/places/lookup-for-invitation',
        payload: { token, query: 'Golden' },
      });
      expect(found.statusCode).toBe(200);
      const place = found.json().places[0];
      const accepted = await t2.app.inject({
        method: 'POST',
        url: '/api/v1/invitations/accept',
        payload: {
          token,
          termsVersion: 1,
          password: 'a-good-long-password',
          fullName: 'Nico Newcomer',
          callsign: 'N0NEW',
          mobilePhone: '(555) 010-0199',
          tshirtSize: 'M',
          homeLocation: {
            label: place.label,
            latitude: place.latitude,
            longitude: place.longitude,
            countryCode: place.countryCode,
            regionName: place.regionName,
            county: place.county,
          },
        },
      });
      expect(accepted.statusCode).toBe(201);
      const [row] = await t2.db.select().from(users).where(eq(users.callsign, 'N0NEW'));
      expect(row).toMatchObject({
        homeLatitude: 39.76,
        homeLongitude: -105.22,
        homeCounty: 'Jefferson County',
      });
    } finally {
      await t2.close();
    }
  });
});
