import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  createEvent,
  createStation,
  createTestApp,
  createUser,
  dbErrorMessage,
  giveEventRole,
  resetDatabase,
  signIn,
  type SignedIn,
  type TestContext,
} from '../../../test/helpers.ts';
import {
  gearCategories,
  gearItems,
  eventRequests,
  events,
  type Event,
  type StationRow,
} from '../../db/schema/index.ts';

describe('requests to work (FR-10)', () => {
  let t: TestContext;
  let event: Event;
  let other: Event;
  let netControl: StationRow;
  let ridgeTop: StationRow;
  let me: SignedIn;
  let myId: string;
  let myRadio: string;
  let someoneElsesRadio: string;

  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(async () => t.close());
  beforeEach(async () => {
    await resetDatabase();
    event = await createEvent(t.db, 'Ridgeline 100K');
    other = await createEvent(t.db, 'Canyon 50');
    await t.db.update(events).set({ status: 'open' }).where(eq(events.id, event.id));
    netControl = await createStation(t.db, event.id, { number: 0, name: 'Net Control' });
    ridgeTop = await createStation(t.db, event.id, { number: 2, name: 'Ridge Top' });
    const user = await createUser(t.db);
    myId = user.id;
    me = await signIn(t.app, user.email);
    const [category] = await t.db.select().from(gearCategories).limit(1);
    const [radio] = await t.db
      .insert(gearItems)
      .values({ userId: user.id, categoryId: category!.id, description: 'Dual-band mobile' })
      .returning();
    myRadio = radio!.id;
    const [theirs] = await t.db
      .insert(gearItems)
      .values({
        userId: (await createUser(t.db)).id,
        categoryId: category!.id,
        description: 'Not mine',
      })
      .returning();
    someoneElsesRadio = theirs!.id;
  });

  const request = (overrides: object = {}) => ({
    availability: 'available',
    stationIds: [ridgeTop.id, netControl.id],
    anyStation: false,
    gearItemIds: [myRadio],
    availableFrom: null,
    availableUntil: null,
    notes: 'Happy to drive the forest road.',
    ...overrides,
  });
  const put = (as: SignedIn, eventId: string, payload: object) =>
    t.app.inject({
      method: 'PUT',
      url: `/api/v1/events/${eventId}/my-request`,
      headers: as.headers,
      payload,
    });
  const get = (as: SignedIn, eventId = event.id) =>
    t.app.inject({
      method: 'GET',
      url: `/api/v1/events/${eventId}/my-request`,
      headers: as.headers,
    });
  const withdraw = (as: SignedIn, eventId = event.id) =>
    t.app.inject({
      method: 'DELETE',
      url: `/api/v1/events/${eventId}/my-request`,
      headers: as.headers,
    });

  it('FR-10.1 FR-10.2 FR-10.4 an operator requests stations in order of preference, with gear', async () => {
    const res = await put(me, event.id, request());
    expect(res.statusCode).toBe(200);
    expect(res.json().request).toMatchObject({
      availability: 'available',
      status: 'pending',
      stations: [
        { id: ridgeTop.id, number: 2, name: 'Ridge Top' },
        { id: netControl.id, number: 0, name: 'Net Control' },
      ],
      gear: [{ id: myRadio, description: 'Dual-band mobile' }],
      availableFrom: null,
      notes: 'Happy to drive the forest road.',
    });
    expect((await get(me)).json().window).toEqual({
      canCreate: true,
      canChange: true,
      reason: null,
    });
  });

  it('FR-10.2 an operator can offer to work any station, alone or after their choices', async () => {
    const any = await put(me, event.id, request({ stationIds: [], anyStation: true }));
    expect(any.json().request).toMatchObject({ stations: [], anyStation: true });
    const after = await put(me, event.id, request({ anyStation: true }));
    expect(after.json().request).toMatchObject({ anyStation: true });
    expect(after.json().request.stations).toHaveLength(2);
  });

  it('FR-10.2 a request needs a station or Any station', async () => {
    const res = await put(me, event.id, request({ stationIds: [] }));
    expect(res.statusCode).toBe(400);
    expect(res.json().error.fields).toHaveProperty('stationIds');
    // Saying “not available” needs neither.
    const declined = await put(
      me,
      event.id,
      request({ availability: 'not_available', stationIds: [], anyStation: true }),
    );
    expect(declined.json().request).toMatchObject({ stations: [], anyStation: false });
  });

  it('FR-10.5 records a partial time window in event time', async () => {
    const res = await put(
      me,
      event.id,
      request({ availableFrom: '2027-06-14T08:00', availableUntil: '2027-06-14T13:30' }),
    );
    // Denver is UTC−6 in June.
    expect(res.json().request).toMatchObject({
      availableFrom: '2027-06-14T14:00:00.000Z',
      availableUntil: '2027-06-14T19:30:00.000Z',
    });
    const backwards = await put(
      me,
      event.id,
      request({ availableFrom: '2027-06-14T13:00', availableUntil: '2027-06-14T08:00' }),
    );
    expect(backwards.statusCode).toBe(400);
    expect(backwards.json().error.fields).toHaveProperty('availableUntil');
  });

  it('“Not available” keeps no stations, gear or time window', async () => {
    const res = await put(
      me,
      event.id,
      request({
        availability: 'not_available',
        availableFrom: '2027-06-14T08:00',
        availableUntil: '2027-06-14T13:30',
      }),
    );
    expect(res.json().request).toMatchObject({
      availability: 'not_available',
      stations: [],
      gear: [],
      availableFrom: null,
    });
  });

  it('only accepts this event’s stations and the operator’s own gear', async () => {
    const elsewhere = await createStation(t.db, other.id, { number: 9 });
    expect((await put(me, event.id, request({ stationIds: [elsewhere.id] }))).statusCode).toBe(400);
    expect(
      (await put(me, event.id, request({ gearItemIds: [someoneElsesRadio] }))).statusCode,
    ).toBe(400);
    expect(
      (await put(me, event.id, request({ stationIds: [ridgeTop.id, ridgeTop.id] }))).statusCode,
    ).toBe(400);
  });

  it('FR-10.6 an operator changes their request, then withdraws it and can send it again', async () => {
    await put(me, event.id, request());
    const changed = await put(
      me,
      event.id,
      request({ availability: 'maybe', stationIds: [], anyStation: true }),
    );
    expect(changed.json().request).toMatchObject({ availability: 'maybe', stations: [] });

    const withdrawn = await withdraw(me);
    expect(withdrawn.json().request.status).toBe('withdrawn');

    const again = await put(me, event.id, request());
    expect(again.json().request.status).toBe('pending');
    // Still one request: the same row is reused.
    expect(await t.db.select().from(eventRequests)).toHaveLength(1);
  });

  it('FR-10.7 new requests only while the event is Open for Requests', async () => {
    const res = await put(
      me,
      other.id,
      request({ stationIds: [], anyStation: true, gearItemIds: [] }),
    );
    expect(res.statusCode).toBe(409);
    expect(res.json().error.message).toContain('Open for Requests');
    expect((await get(me, other.id)).json().window).toMatchObject({
      canCreate: false,
      canChange: true,
    });
  });

  it('FR-10.6 an existing request can still change after requests close, until the event starts', async () => {
    await put(me, event.id, request());
    await t.db.update(events).set({ status: 'staffed' }).where(eq(events.id, event.id));
    expect((await put(me, event.id, request({ availability: 'maybe' }))).statusCode).toBe(200);
    // Withdrawn requests count as new, so they can't come back while requests are closed.
    await withdraw(me);
    expect((await put(me, event.id, request())).statusCode).toBe(409);
  });

  it('FR-10.6 nothing changes once the event has started', async () => {
    await put(me, event.id, request());
    await createStation(t.db, event.id, {
      number: 7,
      opensAt: new Date(Date.now() - 60_000),
      closesAt: new Date(Date.now() + 3_600_000),
    });
    const res = await put(me, event.id, request({ availability: 'maybe' }));
    expect(res.statusCode).toBe(409);
    expect(res.json().error.message).toContain('started');
    expect((await withdraw(me)).statusCode).toBe(409);
  });

  it('FR-1.8 Event Organizers don’t request to work events', async () => {
    const org = await createUser(t.db, { kind: 'organizer' });
    await giveEventRole(t.db, org.id, event.id, 'organizer');
    const organizer = await signIn(t.app, org.email);
    expect((await put(organizer, event.id, request({ gearItemIds: [] }))).statusCode).toBe(403);
  });

  it('FR-9.3 the event list shows the viewer’s own request status', async () => {
    await put(me, event.id, request({ availability: 'maybe' }));
    const list = (
      await t.app.inject({ method: 'GET', url: '/api/v1/events', headers: me.headers })
    ).json().events;
    const mine = Object.fromEntries(
      list.map((r: { name: string; myRequest: unknown }) => [r.name, r.myRequest]),
    );
    expect(mine).toEqual({
      'Canyon 50': null,
      'Ridgeline 100K': { status: 'pending', availability: 'maybe' },
    });
  });

  it('FR-10.8 lists all the operator’s requests with their status', async () => {
    await put(me, event.id, request());
    const res = await t.app.inject({
      method: 'GET',
      url: '/api/v1/requests/mine',
      headers: me.headers,
    });
    expect(res.json().requests).toEqual([
      expect.objectContaining({
        eventName: 'Ridgeline 100K',
        eventStatus: 'open',
        availability: 'available',
        status: 'pending',
        stations: [
          { number: 2, name: 'Ridge Top' },
          { number: 0, name: 'Net Control' },
        ],
      }),
    ]);
    // Nobody else's requests appear.
    const someone = await signIn(t.app, (await createUser(t.db)).email);
    const theirs = await t.app.inject({
      method: 'GET',
      url: '/api/v1/requests/mine',
      headers: someone.headers,
    });
    expect(theirs.json().requests).toEqual([]);
    expect(myId).toBeTruthy();
  });

  it('TR-4.5 the database allows one request per operator per event', async () => {
    const row = { eventId: event.id, userId: myId, availability: 'available' as const };
    await t.db.insert(eventRequests).values(row);
    expect(await dbErrorMessage(t.db.insert(eventRequests).values(row))).toMatch(
      /event_requests_event_user_unique/,
    );
  });
});
