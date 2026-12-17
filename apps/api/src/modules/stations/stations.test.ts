import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  createEvent,
  createTestApp,
  createUser,
  dbErrorMessage,
  giveEventRole,
  resetDatabase,
  signIn,
  type SignedIn,
  type TestContext,
} from '../../../test/helpers.ts';
import { stations } from '../../db/schema/index.ts';
import type { Event } from '../../db/schema/index.ts';

describe('stations (FR-5, FR-6)', () => {
  let t: TestContext;
  let event: Event;
  let other: Event;
  let coordinator: SignedIn;
  let operator: SignedIn;
  let organizer: SignedIn;
  let batteryId: string;

  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(async () => t.close());
  beforeEach(async () => {
    await resetDatabase();
    event = await createEvent(t.db, 'Ridgeline 100K');
    other = await createEvent(t.db, 'Canyon 50');
    const coord = await createUser(t.db);
    const org = await createUser(t.db, { kind: 'organizer' });
    await giveEventRole(t.db, coord.id, event.id, 'coordinator');
    await giveEventRole(t.db, org.id, event.id, 'organizer');
    coordinator = await signIn(t.app, coord.email);
    operator = await signIn(t.app, (await createUser(t.db)).email);
    organizer = await signIn(t.app, org.email);
    const categories = (
      await t.app.inject({
        method: 'GET',
        url: '/api/v1/gear-categories',
        headers: operator.headers,
      })
    ).json().categories;
    batteryId = categories.find((c: { name: string }) => c.name === 'Battery').id;
  });

  const station = (overrides: object = {}) => ({
    number: 3,
    name: 'Ridge Top',
    location: 'Mile 18, forest road 42',
    latitude: 39.7392,
    longitude: -104.9903,
    opensAt: '2027-06-14T06:00',
    closesAt: '2027-06-14T14:30',
    slots: 2,
    notes: 'Generator on site.',
    isNetControl: false,
    requiredGear: [{ categoryId: batteryId, quantity: 2, notes: '100 Ah or more' }],
    ...overrides,
  });
  const add = (as: SignedIn, eventId: string, payload: object) =>
    t.app.inject({
      method: 'POST',
      url: `/api/v1/events/${eventId}/stations`,
      headers: as.headers,
      payload,
    });
  const list = async (as: SignedIn, eventId = event.id) =>
    (
      await t.app.inject({
        method: 'GET',
        url: `/api/v1/events/${eventId}/stations`,
        headers: as.headers,
      })
    ).json().stations;

  it('FR-5.1–5.6 FR-6.1 FR-6.2 an event manager adds a station with required gear', async () => {
    expect((await add(coordinator, event.id, station())).statusCode).toBe(201);
    // FR-6.3: operators see the station and its required gear.
    expect(await list(operator)).toEqual([
      {
        id: expect.any(String),
        number: 3,
        name: 'Ridge Top',
        location: 'Mile 18, forest road 42',
        latitude: 39.7392,
        longitude: -104.9903,
        // Event-local 06:00 and 14:30 in Denver (UTC−6 in June), stored as UTC (TR-4.3).
        opensAt: '2027-06-14T12:00:00.000Z',
        closesAt: '2027-06-14T20:30:00.000Z',
        slots: 2,
        notes: 'Generator on site.',
        isNetControl: false,
        isMobile: false,
        requiredGear: [
          {
            categoryId: batteryId,
            categoryName: 'Battery',
            icon: 'battery',
            quantity: 2,
            notes: '100 Ah or more',
          },
        ],
      },
    ]);
  });

  it('marks one station as Net Control; marking another moves it', async () => {
    await add(
      coordinator,
      event.id,
      station({ number: 0, name: 'Net Control', isNetControl: true }),
    );
    await add(coordinator, event.id, station({ number: 1, name: 'Start' }));
    const second = (
      await add(
        coordinator,
        event.id,
        station({ number: 2, name: 'Backup NCS', isNetControl: true }),
      )
    ).json().id;
    const flags = async () =>
      (await list(operator)).map((s: { name: string; isNetControl: boolean }) => [
        s.name,
        s.isNetControl,
      ]);
    expect(await flags()).toEqual([
      ['Net Control', false],
      ['Start', false],
      ['Backup NCS', true],
    ]);
    expect(second).toEqual(expect.any(String));
  });

  it('TR-4.5 the database allows only one Net Control per event', async () => {
    const row = {
      eventId: event.id,
      name: 'A',
      opensAt: new Date('2027-06-14T12:00:00Z'),
      closesAt: new Date('2027-06-14T20:00:00Z'),
      slots: 1,
      isNetControl: true,
    };
    await t.db.insert(stations).values({ ...row, number: 0 });
    expect(await dbErrorMessage(t.db.insert(stations).values({ ...row, number: 1 }))).toMatch(
      /stations_one_net_control/,
    );
  });

  it('FR-6.1 a station may have no required gear', async () => {
    await add(coordinator, event.id, station({ requiredGear: [] }));
    expect((await list(organizer))[0].requiredGear).toEqual([]);
  });

  it('FR-5.4 rejects a station that closes before it opens', async () => {
    const res = await add(coordinator, event.id, station({ closesAt: '2027-06-14T05:00' }));
    expect(res.statusCode).toBe(400);
    expect(res.json().error.fields).toHaveProperty('closesAt');
  });

  it('FR-5.7 station numbers are unique within an event', async () => {
    await add(coordinator, event.id, station());
    const res = await add(coordinator, event.id, station({ name: 'Second' }));
    expect(res.statusCode).toBe(409);
    expect(res.json().error.fields).toHaveProperty('number');
  });

  it('TR-4.5 the database also enforces unique numbers and closing after opening', async () => {
    const row = {
      eventId: event.id,
      number: 1,
      name: 'A',
      opensAt: new Date('2027-06-14T12:00:00Z'),
      closesAt: new Date('2027-06-14T20:00:00Z'),
      slots: 1,
    };
    await t.db.insert(stations).values(row);
    expect(await dbErrorMessage(t.db.insert(stations).values(row))).toMatch(
      /stations_event_number_unique/,
    );
    expect(
      await dbErrorMessage(
        t.db.insert(stations).values({ ...row, number: 2, closesAt: row.opensAt }),
      ),
    ).toMatch(/stations_closes_after_opens/);
  });

  it('FR-5.1 changes and removes a station; edits replace the gear list', async () => {
    const id = (await add(coordinator, event.id, station())).json().id;
    const url = `/api/v1/events/${event.id}/stations/${id}`;
    const changed = await t.app.inject({
      method: 'PUT',
      url,
      headers: coordinator.headers,
      payload: station({ name: 'Ridge Top North', slots: 3, requiredGear: [] }),
    });
    expect(changed.statusCode).toBe(200);
    expect(await list(operator)).toEqual([
      expect.objectContaining({ name: 'Ridge Top North', slots: 3, requiredGear: [] }),
    ]);
    // Keeping the same number isn't a clash with itself.
    expect(changed.json()).toEqual({ ok: true });

    await t.app.inject({ method: 'DELETE', url, headers: coordinator.headers });
    expect(await list(operator)).toEqual([]);
  });

  it('FR-1.6 FR-1.9 only that event’s managers change stations', async () => {
    expect((await add(operator, event.id, station())).statusCode).toBe(403);
    expect((await add(organizer, event.id, station())).statusCode).toBe(403);
    expect((await add(coordinator, other.id, station())).statusCode).toBe(403);
  });

  it('rejects unknown gear categories', async () => {
    const res = await add(
      coordinator,
      event.id,
      station({
        requiredGear: [
          { categoryId: '0198a000-0000-7000-8000-000000000000', quantity: 1, notes: null },
        ],
      }),
    );
    expect(res.statusCode).toBe(400);
  });
});
