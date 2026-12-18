import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createTestApp,
  createUser,
  eventTypeId,
  resetDatabase,
  signIn,
  type SignedIn,
  type TestContext,
} from '../../../test/helpers.ts';
import {
  assignments,
  events,
  gearCategories,
  gearItems,
  stationGear,
  stations,
  users,
} from '../../db/schema/index.ts';

const EVENTS = 1000;
const MEMBERS = 5000;

/** A repeatable spread of points across Colorado. */
const spread = (i: number) => ({
  latitude: 37 + ((i * 37) % 400) / 100,
  longitude: -109 + ((i * 53) % 700) / 100,
});

describe('NFR-3.2 search performance', () => {
  let t: TestContext;
  let as: SignedIn;

  beforeAll(async () => {
    t = await createTestApp();
    await resetDatabase();
    const me = await createUser(t.db, {
      homeLatitude: 39.74,
      homeLongitude: -104.99,
      homeLabel: 'Denver',
    });
    as = await signIn(t.app, me.email);
    const owner = await createUser(t.db, { isEventAdmin: true });
    const typeId = await eventTypeId(t.db);
    const categories = await t.db.select({ id: gearCategories.id }).from(gearCategories);

    // Members, with a password hash that is never checked.
    const memberRows = Array.from({ length: MEMBERS }, (_, i) => ({
      email: `member${i}@perf.example.org`,
      passwordHash: 'x',
      kind: 'operator' as const,
      fullName: `Member ${i}`,
      callsign: `P${i}PERF`,
      homeLabel: 'Somewhere',
      ...(() => {
        const p = spread(i);
        return { homeLatitude: p.latitude, homeLongitude: p.longitude };
      })(),
      operatorSearchOptIn: i % 3 === 0,
    }));
    const memberIds: string[] = [];
    for (let i = 0; i < memberRows.length; i += 1000)
      memberIds.push(
        ...(
          await t.db
            .insert(users)
            .values(memberRows.slice(i, i + 1000))
            .returning({ id: users.id })
        ).map((r) => r.id),
      );
    await t.db
      .insert(gearItems)
      .values(
        memberIds
          .slice(0, 2000)
          .map((userId, i) => ({ userId, categoryId: categories[i % categories.length]!.id })),
      );
    await t.db.insert(gearItems).values({ userId: me.id, categoryId: categories[0]!.id });

    // Upcoming events with three stations each, gear needs and some shifts.
    const eventRows = Array.from({ length: EVENTS }, (_, i) => {
      const day = `2027-${String((i % 12) + 1).padStart(2, '0')}-${String((i % 27) + 1).padStart(2, '0')}`;
      return {
        name: `Event ${i}`,
        startDate: day,
        endDate: day,
        timeZone: 'America/Denver',
        status: i % 2 ? ('open' as const) : ('planned' as const),
        eventTypeId: typeId,
        ownerId: owner.id,
        countryCode: 'US',
        regionName: 'Colorado',
        county: `County ${i % 60}`,
        ...spread(i * 7),
      };
    });
    const eventIds: { id: string; startDate: string }[] = [];
    for (let i = 0; i < eventRows.length; i += 500)
      eventIds.push(
        ...(await t.db
          .insert(events)
          .values(eventRows.slice(i, i + 500))
          .returning({ id: events.id, startDate: events.startDate })),
      );
    const stationRows = eventIds.flatMap((e) =>
      [1, 2, 3].map((n) => ({
        eventId: e.id,
        number: n,
        name: `Station ${n}`,
        opensAt: new Date(`${e.startDate}T13:00:00Z`),
        closesAt: new Date(`${e.startDate}T21:00:00Z`),
        slots: 2,
      })),
    );
    const stationIds: { id: string; eventId: string; opensAt: Date }[] = [];
    for (let i = 0; i < stationRows.length; i += 1000)
      stationIds.push(
        ...(await t.db
          .insert(stations)
          .values(stationRows.slice(i, i + 1000))
          .returning({ id: stations.id, eventId: stations.eventId, opensAt: stations.opensAt })),
      );
    for (let i = 0; i < stationIds.length; i += 1000)
      await t.db.insert(stationGear).values(
        stationIds.slice(i, i + 1000).map((s, j) => ({
          stationId: s.id,
          categoryId: categories[(i + j) % categories.length]!.id,
          quantity: 1,
        })),
      );
    const shiftRows = stationIds
      .filter((_, i) => i % 2 === 0)
      .map((s, i) => ({
        eventId: s.eventId,
        stationId: s.id,
        userId: memberIds[i % memberIds.length]!,
        startsAt: s.opensAt,
        endsAt: new Date(s.opensAt.getTime() + 4 * 3_600_000),
      }));
    for (let i = 0; i < shiftRows.length; i += 1000)
      await t.db.insert(assignments).values(shiftRows.slice(i, i + 1000));
  }, 120_000);
  afterAll(async () => t.close());

  const timed = async (url: string) => {
    await t.app.inject({ method: 'GET', url, headers: as.headers }); // warm up
    const started = performance.now();
    const res = await t.app.inject({ method: 'GET', url, headers: as.headers });
    const ms = performance.now() - started;
    expect(res.statusCode).toBe(200);
    return { ms, body: res.json() };
  };

  it('event searches return within 1 second with 1,000 upcoming events and 5,000 members', async () => {
    for (const url of [
      '/api/v1/events',
      '/api/v1/events?near=home&within=80&sort=distance',
      '/api/v1/events?near=home&sort=mine&open=true&needsOperators=true',
      '/api/v1/events?myGear=true&region=county%201',
      '/api/v1/public/events',
    ]) {
      const { ms, body } = await timed(url);
      expect(body.events.length, url).toBeGreaterThan(0);
      expect(ms, url).toBeLessThan(1000);
    }
  });
});
