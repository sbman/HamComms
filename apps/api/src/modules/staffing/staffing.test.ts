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
  gearCategories,
  gearItems,
  eventRequests,
  events,
  stationGear,
  assignments,
  groupMembers,
  groups,
  type Event,
  type StationRow,
  type User,
  users,
} from '../../db/schema/index.ts';

describe('staffing (FR-11)', () => {
  let t: TestContext;
  let event: Event;
  let ridgeTop: StationRow; // 12:00–20:00 UTC, 2 slots
  let lookout: StationRow; // 14:00–22:00 UTC, 1 slot (overlaps Ridge Top)
  let dawn: StationRow; // 04:00–08:00 UTC, 1 slot (no overlap)
  let coordinator: SignedIn;
  let coordinatorId: string;
  let parker: User;
  let quinn: User;
  let asParker: SignedIn;
  let asQuinn: SignedIn;

  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(async () => t.close());
  beforeEach(async () => {
    await resetDatabase();
    event = await createEvent(t.db, 'Ridgeline 100K');
    await t.db.update(events).set({ status: 'open' }).where(eq(events.id, event.id));
    ridgeTop = await createStation(t.db, event.id, { number: 2, name: 'Ridge Top', slots: 2 });
    lookout = await createStation(t.db, event.id, {
      number: 4,
      name: 'Lookout',
      slots: 1,
      opensAt: new Date('2027-06-14T14:00:00Z'),
      closesAt: new Date('2027-06-14T22:00:00Z'),
    });
    dawn = await createStation(t.db, event.id, {
      number: 1,
      name: 'Aspen Flats',
      slots: 1,
      opensAt: new Date('2027-06-14T04:00:00Z'),
      closesAt: new Date('2027-06-14T08:00:00Z'),
    });
    const c = await createUser(t.db, { fullName: 'Casey Coordinator' });
    await giveEventRole(t.db, c.id, event.id, 'coordinator');
    coordinator = await signIn(t.app, c.email);
    coordinatorId = c.id;
    parker = await createUser(t.db, { fullName: 'Parker Operator', mobilePhone: '555-0101' });
    quinn = await createUser(t.db, { fullName: 'Quinn Operator', contactSharing: true });
    // FR-11.2: the Coordinator may assign members of their group without a request.
    const [team] = await t.db.insert(groups).values({ name: 'Ridgeline Team' }).returning();
    await t.db
      .insert(groupMembers)
      .values([c.id, parker.id, quinn.id].map((userId) => ({ groupId: team!.id, userId })));
    asParker = await signIn(t.app, parker.email);
    asQuinn = await signIn(t.app, quinn.email);
    t.emails.length = 0;
  });

  const call = (
    as: SignedIn,
    method: 'GET' | 'POST' | 'PUT' | 'DELETE',
    url: string,
    payload?: object,
  ) => t.app.inject({ method, url: `/api/v1${url}`, headers: as.headers, payload });
  const assign = (stationId: string, userId: string, confirmWarnings = false) =>
    call(coordinator, 'POST', `/events/${event.id}/assignments`, {
      stationId,
      userId,
      confirmWarnings,
    });
  const staffing = async (as = coordinator) =>
    (await call(as, 'GET', `/events/${event.id}/staffing`)).json();
  const request = (as: SignedIn, overrides: object = {}) =>
    call(as, 'PUT', `/events/${event.id}/my-request`, {
      availability: 'available',
      stationIds: [lookout.id],
      anyStation: true,
      gearItemIds: [],
      availableFrom: null,
      availableUntil: null,
      notes: null,
      ...overrides,
    });

  it('FR-11.2 FR-11.3 assigns operators, counts filled slots and emails them', async () => {
    expect((await assign(ridgeTop.id, parker.id)).statusCode).toBe(201);
    const data = await staffing();
    const station = data.stations.find((s: { id: string }) => s.id === ridgeTop.id);
    expect(station.assignments).toEqual([
      expect.objectContaining({ fullName: 'Parker Operator', phone: '555-0101' }),
    ]);
    expect(t.emails).toEqual([
      expect.objectContaining({ to: parker.email, subject: "You're assigned to Ridgeline 100K" }),
    ]);
    expect(t.emails[0]!.text).toContain('02 Ridge Top');
  });

  it('FR-11.2 assigns someone who didn’t request, and their request status follows', async () => {
    await request(asQuinn);
    expect((await assign(dawn.id, parker.id)).statusCode).toBe(201);
    const { id } = (await assign(lookout.id, quinn.id)).json();
    let reviews = (await staffing()).requests;
    expect(reviews).toEqual([
      expect.objectContaining({ fullName: 'Quinn Operator', status: 'assigned' }),
    ]);

    expect(
      (await call(coordinator, 'DELETE', `/events/${event.id}/assignments/${id}`)).statusCode,
    ).toBe(200);
    reviews = (await staffing()).requests;
    expect(reviews[0].status).toBe('pending');
    expect(t.emails.at(-1)).toMatchObject({ to: quinn.email });
    expect(t.emails.at(-1)!.subject).toContain('removed');
  });

  it('FR-11.2 assigns only people who asked to work the event or are in the manager’s groups', async () => {
    const stranger = await createUser(t.db, { fullName: 'Sam Stranger' });
    const names = async () =>
      (await call(coordinator, 'GET', `/events/${event.id}/stations/${ridgeTop.id}/candidates`))
        .json()
        .candidates.map((c: { fullName: string }) => c.fullName);
    expect(await names()).not.toContain('Sam Stranger');
    const refused = await assign(ridgeTop.id, stranger.id);
    expect(refused.statusCode).toBe(400);
    expect(refused.json().error.code).toBe('NOT_ASSIGNABLE');
    // Once they ask to work it (as an invited member does), they can be assigned.
    await request(await signIn(t.app, stranger.email));
    expect(await names()).toContain('Sam Stranger');
    expect((await assign(ridgeTop.id, stranger.id)).statusCode).toBe(201);
  });

  it('FR-11.2 the event’s managers can be assigned by any of its managers, themselves included', async () => {
    const owner = (await t.db.select().from(users).where(eq(users.id, event.ownerId!)))[0]!;
    const second = await createUser(t.db, { fullName: 'Robin Coordinator' });
    await giveEventRole(t.db, second.id, event.id, 'coordinator');
    const names = async (as: SignedIn) =>
      (await call(as, 'GET', `/events/${event.id}/stations/${ridgeTop.id}/candidates`))
        .json()
        .candidates.map((c: { fullName: string }) => c.fullName);
    // Neither asked to work the event nor shares a group with the Coordinator.
    expect(await names(coordinator)).toEqual(
      expect.arrayContaining([owner.fullName, 'Robin Coordinator']),
    );
    expect((await assign(ridgeTop.id, second.id)).statusCode).toBe(201);
    // The Event Administrator assigns themselves.
    const asOwner = await signIn(t.app, owner.email);
    const self = await call(asOwner, 'POST', `/events/${event.id}/assignments`, {
      stationId: dawn.id,
      userId: owner.id,
      confirmWarnings: false,
    });
    expect(self.statusCode).toBe(201);
    // Managers of another event aren't assignable here.
    const elsewhere = await createUser(t.db, { fullName: 'Avery Elsewhere' });
    await giveEventRole(
      t.db,
      elsewhere.id,
      (await createEvent(t.db, 'Canyon 50')).id,
      'coordinator',
    );
    expect(await names(coordinator)).not.toContain('Avery Elsewhere');
  });

  it('FR-11.14 a manager can’t assign themselves to two places at once, even confirming', async () => {
    const [me] = await t.db.select().from(users).where(eq(users.fullName, 'Casey Coordinator'));
    expect((await assign(ridgeTop.id, me!.id)).statusCode).toBe(201);
    const clash = await assign(lookout.id, me!.id, true);
    expect(clash.statusCode).toBe(409);
    expect(clash.json().error.code).toBe('SELF_CLASH');
    expect(clash.json().error.message).toContain('Already at 02 Ridge Top');
    // Moving their own shift into a clash is refused the same way.
    const { id } = (await assign(dawn.id, me!.id)).json();
    const moved = await call(coordinator, 'PUT', `/events/${event.id}/assignments/${id}`, {
      stationId: lookout.id,
      startsAt: '2027-06-14T08:00',
      endsAt: '2027-06-14T12:00',
      confirmWarnings: true,
    });
    expect(moved.statusCode).toBe(409);
    expect(moved.json().error.code).toBe('SELF_CLASH');
    // Others can still be assigned over a warning once it's confirmed (FR-11.4).
    expect((await assign(ridgeTop.id, parker.id)).statusCode).toBe(201);
    expect((await assign(lookout.id, parker.id, true)).statusCode).toBe(201);
  });

  it('TR-4.6 never overstaffs by accident, even when two managers assign at once', async () => {
    const results = await Promise.all([
      assign(lookout.id, parker.id),
      assign(lookout.id, quinn.id),
    ]);
    expect(results.map((r) => r.statusCode).sort()).toEqual([201, 409]);
    const refused = results.find((r) => r.statusCode === 409)!.json().error;
    expect(refused.code).toBe('ASSIGNMENT_WARNINGS');
    expect(refused.message).toContain('Lookout is full');
  });

  it('FR-11.4 warns about overlapping shifts and hours outside availability', async () => {
    // Available 08:00–12:00 MDT (14:00–18:00 UTC); Ridge Top is open 12:00–20:00 UTC.
    await request(asParker, {
      availableFrom: '2027-06-14T08:00',
      availableUntil: '2027-06-14T12:00',
    });
    await assign(ridgeTop.id, parker.id);
    const res = await assign(lookout.id, parker.id);
    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe('ASSIGNMENT_WARNINGS');

    const { candidates } = (
      await call(coordinator, 'GET', `/events/${event.id}/stations/${lookout.id}/candidates`)
    ).json();
    const p = candidates.find((c: { userId: string }) => c.userId === parker.id);
    expect(p.suggested).toEqual({
      startsAt: '2027-06-14T14:00:00.000Z',
      endsAt: '2027-06-14T18:00:00.000Z',
    });
    expect(p.warnings).toEqual([
      expect.objectContaining({
        kind: 'overlap',
        message: expect.stringContaining('02 Ridge Top'),
      }),
    ]);
    // Hours outside their availability get that warning too.
    const late = await call(coordinator, 'POST', `/events/${event.id}/assignments`, {
      stationId: dawn.id,
      userId: parker.id,
      startsAt: '2027-06-13T22:00',
      endsAt: '2027-06-14T02:00',
    });
    expect(late.json().error.message).toContain('Available only');
    // Confirmed, it goes ahead.
    expect((await assign(lookout.id, parker.id, true)).statusCode).toBe(201);
  });

  it('FR-7.7 TR-5.21 candidates show contacts only for people working the event, and never name others’ events', async () => {
    // Parker works another event, by another Event Administrator, at the same hours.
    const other = await createEvent(t.db, 'Private Exercise');
    const otherStation = await createStation(t.db, other.id, { number: 7, name: 'Hilltop' });
    await t.db.insert(assignments).values({
      eventId: other.id,
      stationId: otherStation.id,
      userId: parker.id,
      startsAt: otherStation.opensAt,
      endsAt: otherStation.closesAt,
    });
    const { candidates } = (
      await call(coordinator, 'GET', `/events/${event.id}/stations/${ridgeTop.id}/candidates`)
    ).json();
    const p = candidates.find((c: { userId: string }) => c.userId === parker.id);
    expect(p).toMatchObject({ fullName: 'Parker Operator', email: null, phone: null });
    expect(p.warnings[0].message).toMatch(/^Already working another event/);
    expect(JSON.stringify(p.warnings)).not.toContain('Private Exercise');
    // Once they ask to work it, the event's managers see their details.
    await request(asParker);
    const after = (
      await call(coordinator, 'GET', `/events/${event.id}/stations/${ridgeTop.id}/candidates`)
    ).json().candidates;
    expect(after.find((c: { userId: string }) => c.userId === parker.id).email).toBe(parker.email);
  });

  it('FR-11.2 FR-11.3 staffs part of a station, leaving the rest for someone else', async () => {
    // Parker can only work 08:00–11:00 MDT (14:00–17:00 UTC); Lookout needs 14:00–22:00 UTC.
    await request(asParker, {
      availableFrom: '2027-06-14T08:00',
      availableUntil: '2027-06-14T11:00',
    });
    await assign(lookout.id, parker.id);
    let station = (await staffing()).stations.find((s: { id: string }) => s.id === lookout.id);
    expect(station.assignments[0]).toMatchObject({
      startsAt: '2027-06-14T14:00:00.000Z',
      endsAt: '2027-06-14T17:00:00.000Z',
    });

    // Quinn takes the remaining hours in the same slot.
    const rest = await call(coordinator, 'POST', `/events/${event.id}/assignments`, {
      stationId: lookout.id,
      userId: quinn.id,
      startsAt: '2027-06-14T11:00',
      endsAt: '2027-06-14T16:00',
    });
    expect(rest.statusCode).toBe(201);
    station = (await staffing()).stations.find((s: { id: string }) => s.id === lookout.id);
    expect(station.assignments).toHaveLength(2);
  });

  it('FR-11.15 overstaffs a station only after the manager confirms', async () => {
    const shift = (userId: string, startsAt: string, endsAt: string, confirmWarnings = false) =>
      call(coordinator, 'POST', `/events/${event.id}/assignments`, {
        stationId: lookout.id,
        userId,
        startsAt,
        endsAt,
        confirmWarnings,
      });
    expect((await shift(parker.id, '2027-06-14T08:00', '2027-06-14T12:00')).statusCode).toBe(201);
    // Lookout has one slot: Quinn's hours overlap Parker's from 11:00 to 12:00.
    const warned = await shift(quinn.id, '2027-06-14T11:00', '2027-06-14T16:00');
    expect(warned.statusCode).toBe(409);
    expect(warned.json().error.code).toBe('ASSIGNMENT_WARNINGS');
    expect(warned.json().error.message).toMatch(
      /Lookout is full .*11:00.*12:00.*\(1 of 1 on duty\)/,
    );
    const confirmed = await shift(quinn.id, '2027-06-14T11:00', '2027-06-14T16:00', true);
    expect(confirmed.statusCode).toBe(201);

    // Assign myself works the same way (no SELF_CLASH: they're nowhere else then).
    const self = await shift(coordinatorId, '2027-06-14T08:00', '2027-06-14T16:00');
    expect(self.json().error.message).toContain('(2 of 1 on duty)');
    expect(
      (await shift(coordinatorId, '2027-06-14T08:00', '2027-06-14T16:00', true)).statusCode,
    ).toBe(201);

    // Moving someone in, or changing a shift's hours into a full time, warns too.
    const robin = await createUser(t.db, { fullName: 'Robin Operator' });
    const [team] = await t.db.select().from(groups);
    await t.db.insert(groupMembers).values({ groupId: team!.id, userId: robin.id });
    const { id } = (await assign(ridgeTop.id, robin.id)).json();
    const move = (confirmWarnings: boolean) =>
      call(coordinator, 'PUT', `/events/${event.id}/assignments/${id}`, {
        stationId: lookout.id,
        startsAt: '2027-06-14T09:00',
        endsAt: '2027-06-14T10:00',
        confirmWarnings,
      });
    expect((await move(false)).json().error.message).toContain('Lookout is full');
    expect((await move(true)).statusCode).toBe(200);

    // Everyone is listed; the station counts as fully staffed, never as needing people.
    const station = (await staffing()).stations.find((s: { id: string }) => s.id === lookout.id);
    expect(station.assignments).toHaveLength(4);
    // The schedule (and so print, PDF and CSV) lists everyone (FR-12.1).
    const schedule = (await call(coordinator, 'GET', `/events/${event.id}/schedule`)).json();
    expect(
      schedule.stations.find((s: { id: string }) => s.id === lookout.id).operators,
    ).toHaveLength(4);
  });

  it('FR-11.15 slots can’t be lowered below those on duty, but an overstaffed station still saves', async () => {
    await assign(ridgeTop.id, parker.id);
    await assign(ridgeTop.id, quinn.id);
    await assign(ridgeTop.id, coordinatorId, true); // 3 on duty, 2 slots
    const edit = (changes: object) =>
      call(coordinator, 'PUT', `/events/${event.id}/stations/${ridgeTop.id}`, {
        number: ridgeTop.number,
        name: ridgeTop.name,
        location: null,
        latitude: null,
        longitude: null,
        opensAt: '2027-06-14T06:00',
        closesAt: '2027-06-14T14:00',
        slots: 2,
        notes: 'Bring a chair',
        isNetControl: false,
        isMobile: false,
        requiredGear: [],
        ...changes,
      });
    const saved = await edit({});
    expect(saved.statusCode, saved.body).toBe(200);
    const lowered = await edit({ slots: 1 });
    expect(lowered.statusCode).toBe(409);
    expect(lowered.json().error.code).toBe('SLOTS_BELOW_ASSIGNED');
    expect((await edit({ slots: 3 })).statusCode).toBe(200);
  });

  it('keeps shifts within the station’s hours', async () => {
    const res = await call(coordinator, 'POST', `/events/${event.id}/assignments`, {
      stationId: lookout.id,
      userId: parker.id,
      startsAt: '2027-06-14T06:00',
      endsAt: '2027-06-14T12:00',
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.fields).toHaveProperty('endsAt');
  });

  it('FR-11.6 changes someone’s hours and tells them', async () => {
    const { id } = (await assign(ridgeTop.id, parker.id)).json();
    t.emails.length = 0;
    const res = await call(coordinator, 'PUT', `/events/${event.id}/assignments/${id}`, {
      stationId: ridgeTop.id,
      startsAt: '2027-06-14T09:00',
      endsAt: '2027-06-14T12:00',
    });
    expect(res.statusCode).toBe(200);
    expect(t.emails[0]!.subject).toBe('Your assignment for Ridgeline 100K has changed');
    expect(t.emails[0]!.text).toMatch(/Now: 02 Ridge Top, Mon 14 Jun 09:00 – 12:00 MDT/);
  });

  it('moves shifts with the station’s hours, and removes those left outside', async () => {
    const whole = (await assign(ridgeTop.id, parker.id)).json().id;
    await call(coordinator, 'POST', `/events/${event.id}/assignments`, {
      stationId: ridgeTop.id,
      userId: quinn.id,
      startsAt: '2027-06-14T12:00',
      endsAt: '2027-06-14T14:00',
    });
    t.emails.length = 0;
    // Ridge Top now closes at 11:00 MDT: Parker's whole-window shift follows; Quinn's is gone.
    const res = await call(coordinator, 'PUT', `/events/${event.id}/stations/${ridgeTop.id}`, {
      number: 2,
      name: 'Ridge Top',
      location: null,
      latitude: null,
      longitude: null,
      opensAt: '2027-06-14T06:00',
      closesAt: '2027-06-14T11:00',
      slots: 2,
      notes: null,
      isNetControl: false,
      requiredGear: [],
    });
    expect(res.statusCode).toBe(200);
    const station = (await staffing()).stations.find((s: { id: string }) => s.id === ridgeTop.id);
    expect(station.assignments).toEqual([
      expect.objectContaining({ id: whole, endsAt: '2027-06-14T17:00:00.000Z' }),
    ]);
    expect(t.emails.map((e) => e.to).sort()).toEqual([parker.email, quinn.email].sort());
  });

  it('FR-11.2 moves an assignment, telling the operator both stations', async () => {
    const { id } = (await assign(dawn.id, parker.id)).json();
    const moved = await call(coordinator, 'PUT', `/events/${event.id}/assignments/${id}`, {
      stationId: ridgeTop.id,
    });
    expect(moved.statusCode).toBe(200);
    const data = await staffing();
    expect(
      data.stations.find((s: { id: string }) => s.id === ridgeTop.id).assignments,
    ).toHaveLength(1);
    expect(data.stations.find((s: { id: string }) => s.id === dawn.id).assignments).toHaveLength(0);
    expect(t.emails.at(-1)!.text).toMatch(/Now: 02 Ridge Top[\s\S]*Before: 01 Aspen Flats/);
  });

  it('FR-6.4 FR-6.5 compares required gear with what assigned operators offered', async () => {
    const [battery] = await t.db
      .select()
      .from(gearCategories)
      .where(eq(gearCategories.name, 'Battery'));
    await t.db
      .insert(stationGear)
      .values({ stationId: lookout.id, categoryId: battery!.id, quantity: 2 });
    const [item] = await t.db
      .insert(gearItems)
      .values({ userId: parker.id, categoryId: battery!.id, quantity: 1 })
      .returning();
    await request(asParker, { gearItemIds: [item!.id] });

    const { candidates } = (
      await call(coordinator, 'GET', `/events/${event.id}/stations/${lookout.id}/candidates`)
    ).json();
    expect(candidates[0]).toMatchObject({
      userId: parker.id,
      gearMatches: ['Battery'],
      request: { rank: 1 },
    });

    await assign(lookout.id, parker.id);
    const station = (await staffing()).stations.find((s: { id: string }) => s.id === lookout.id);
    expect(station.gearCoverage).toEqual([
      expect.objectContaining({ categoryName: 'Battery', required: 2, offered: 1 }),
    ]);
  });

  it('FR-10.8 a manager marks a request Not Assigned, but not while it is assigned', async () => {
    const { request: mine } = (await request(asQuinn)).json();
    const decide = (status: string) =>
      call(coordinator, 'PUT', `/events/${event.id}/requests/${mine.id}/decision`, { status });
    expect((await decide('not_assigned')).statusCode).toBe(200);
    expect(
      (await call(asQuinn, 'GET', `/events/${event.id}/my-request`)).json().request.status,
    ).toBe('not_assigned');
    await assign(lookout.id, quinn.id);
    expect((await decide('pending')).statusCode).toBe(409);
  });

  it('withdrawing frees the operator’s stations and tells the Coordinators', async () => {
    await request(asQuinn);
    await assign(lookout.id, quinn.id);
    t.emails.length = 0;
    expect((await call(asQuinn, 'DELETE', `/events/${event.id}/my-request`)).statusCode).toBe(200);
    expect(
      (await staffing()).stations.find((s: { id: string }) => s.id === lookout.id).assignments,
    ).toEqual([]);
    expect(t.emails).toEqual([
      expect.objectContaining({
        subject: expect.stringMatching(/^Quinn Operator .*withdrew from Ridgeline 100K$/),
      }),
    ]);
  });

  it('FR-11.6 emails assigned operators when their station or event changes', async () => {
    await assign(ridgeTop.id, parker.id);
    t.emails.length = 0;
    const res = await call(coordinator, 'PUT', `/events/${event.id}/stations/${ridgeTop.id}`, {
      number: 2,
      name: 'Ridge Top',
      location: 'Mile 18',
      latitude: null,
      longitude: null,
      opensAt: '2027-06-14T07:00',
      closesAt: '2027-06-14T14:00',
      slots: 2,
      notes: null,
      isNetControl: false,
      requiredGear: [],
    });
    expect(res.statusCode).toBe(200);
    expect(t.emails).toEqual([expect.objectContaining({ to: parker.email })]);
    expect(t.emails[0]!.text).toContain('hours are now Mon 14 Jun 07:00 – 14:00 MDT');
    expect(t.emails[0]!.text).toContain('location is now Mile 18');
  });

  it('refuses to reduce slots below the operators assigned', async () => {
    await assign(ridgeTop.id, parker.id);
    await assign(ridgeTop.id, quinn.id);
    const res = await call(coordinator, 'PUT', `/events/${event.id}/stations/${ridgeTop.id}`, {
      number: 2,
      name: 'Ridge Top',
      location: null,
      latitude: null,
      longitude: null,
      opensAt: '2027-06-14T06:00',
      closesAt: '2027-06-14T14:00',
      slots: 1,
      notes: null,
      isNetControl: false,
      requiredGear: [],
    });
    expect(res.statusCode).toBe(409);
    expect(res.json().error.fields).toHaveProperty('slots');
  });

  it('FR-11.7 emails everyone assigned, replying to the sender', async () => {
    await assign(ridgeTop.id, parker.id);
    await request(asQuinn);
    t.emails.length = 0;
    const res = await call(coordinator, 'POST', `/events/${event.id}/messages`, {
      audience: 'assigned',
      subject: 'Radio check',
      body: 'Net opens at 05:00.',
    });
    expect(res.json()).toEqual({ sent: 1 });
    expect(t.emails).toEqual([
      expect.objectContaining({ to: parker.email, subject: 'Ridgeline 100K: Radio check' }),
    ]);
    expect(t.emails[0]!.replyTo).toBeTruthy();
    const requested = await call(coordinator, 'POST', `/events/${event.id}/messages`, {
      audience: 'requested',
      subject: 'Thanks',
      body: 'Thanks for offering.',
    });
    expect(requested.json()).toEqual({ sent: 1 });
  });

  it('FR-11.5 FR-10.3 an operator sees their assignment and the team, with shared contacts only', async () => {
    await assign(ridgeTop.id, parker.id);
    await assign(ridgeTop.id, quinn.id);
    const parkerAgain = await signIn(t.app, parker.email); // the session now knows the assignment
    const mine = (await call(parkerAgain, 'GET', '/assignments/mine')).json().assignments;
    expect(mine).toEqual([
      expect.objectContaining({
        event: expect.objectContaining({ name: 'Ridgeline 100K' }),
        station: expect.objectContaining({ name: 'Ridge Top' }),
        filled: 2,
      }),
    ]);
    const team = (await call(parkerAgain, 'GET', `/events/${event.id}/team`)).json();
    const members = team.stations.find((s: { id: string }) => s.id === ridgeTop.id).members;
    // Quinn shares contact details; Parker sees their own.
    expect(members).toEqual([
      expect.objectContaining({ fullName: 'Parker Operator', phone: '555-0101' }),
      expect.objectContaining({ fullName: 'Quinn Operator', email: quinn.email }),
    ]);
  });

  it('FR-10.3 hides contacts of operators who don’t share them, from other operators', async () => {
    await assign(ridgeTop.id, parker.id);
    await assign(lookout.id, quinn.id, true);
    const quinnAgain = await signIn(t.app, quinn.email);
    const team = (await call(quinnAgain, 'GET', `/events/${event.id}/team`)).json();
    const p = team.stations.find((s: { id: string }) => s.id === ridgeTop.id).members[0];
    expect(p).toMatchObject({ fullName: 'Parker Operator', phone: null, email: null });
  });

  it('only event managers staff; organizers see staffing read-only; unassigned operators see no team', async () => {
    expect((await assign(ridgeTop.id, parker.id)).statusCode).toBe(201);
    const asOther = await signIn(t.app, (await createUser(t.db)).email);
    expect(
      (
        await call(asOther, 'POST', `/events/${event.id}/assignments`, {
          stationId: dawn.id,
          userId: quinn.id,
        })
      ).statusCode,
    ).toBe(403);
    expect((await call(asOther, 'GET', `/events/${event.id}/staffing`)).statusCode).toBe(403);
    expect((await call(asOther, 'GET', `/events/${event.id}/team`)).statusCode).toBe(403);

    const org = await createUser(t.db, { kind: 'organizer' });
    await giveEventRole(t.db, org.id, event.id, 'organizer');
    const asOrg = await signIn(t.app, org.email);
    const seen = await staffing(asOrg);
    expect(seen.canManage).toBe(false);
    expect(seen.requests).toBeNull();
    // Parker doesn't share contact details, so the organizer doesn't see them.
    expect(
      seen.stations.find((s: { id: string }) => s.id === ridgeTop.id).assignments[0],
    ).toMatchObject({
      phone: null,
    });
  });

  it('FR-4.11 assignments count as history when deleting an event', async () => {
    await assign(ridgeTop.id, parker.id);
    const [owner] = await t.db.select().from(users).where(eq(users.id, event.ownerId!));
    const eventAdmin = await signIn(t.app, owner!.email);
    const res = await call(eventAdmin, 'DELETE', `/events/${event.id}`);
    expect(res.statusCode).toBe(409);
  });

  it('the request list includes availability windows and offered gear for review (FR-11.1)', async () => {
    await request(asParker, {
      availableFrom: '2027-06-14T06:00',
      availableUntil: '2027-06-14T12:00',
    });
    const [review] = (await staffing()).requests;
    expect(review).toMatchObject({
      fullName: 'Parker Operator',
      availableFrom: '2027-06-14T12:00:00.000Z',
      stations: [{ id: lookout.id, number: 4, name: 'Lookout' }],
      anyStation: true,
    });
    expect(await t.db.select().from(eventRequests)).toHaveLength(1);
  });
});
