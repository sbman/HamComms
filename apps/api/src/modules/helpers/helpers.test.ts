import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  createEvent,
  createStation,
  createTestApp,
  createUser,
  resetDatabase,
  signIn,
  tokenFromEmail,
  type SignedIn,
  type TestContext,
} from '../../../test/helpers.ts';
import {
  assignments,
  events,
  gearCategories,
  groupMembers,
  groups,
  helpers,
  stationGear,
  type Event,
  type StationRow,
  type User,
} from '../../db/schema/index.ts';

describe('helpers who aren’t on HamComms (FR-11.8–FR-11.13, FR-14.7)', () => {
  let t: TestContext;
  let groupId: string;
  let manager: User;
  let asManager: SignedIn;
  let asMember: SignedIn;
  let asOutsider: SignedIn;
  let event: Event;
  let station: StationRow;
  let battery: string;

  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(async () => t.close());
  beforeEach(async () => {
    await resetDatabase();
    manager = await createUser(t.db, { isEventAdmin: true, fullName: 'Ellis Eventadmin' });
    const member = await createUser(t.db, { fullName: 'Parker Operator' });
    const [group] = await t.db.insert(groups).values({ name: 'Ridgeline Team' }).returning();
    groupId = group!.id;
    await t.db.insert(groupMembers).values([
      { groupId, userId: manager.id, role: 'manager' },
      { groupId, userId: member.id },
    ]);
    asManager = await signIn(t.app, manager.email);
    asMember = await signIn(t.app, member.email);
    asOutsider = await signIn(t.app, (await createUser(t.db, { fullName: 'Sam Outsider' })).email);
    event = await createEvent(t.db, 'Ridgeline 100K', manager.id);
    await t.db.update(events).set({ status: 'open' }).where(eq(events.id, event.id));
    station = await createStation(t.db, event.id, { slots: 1 });
    battery = (await t.db.select().from(gearCategories).limit(1))[0]!.id;
    await t.db
      .insert(stationGear)
      .values({ stationId: station.id, categoryId: battery, quantity: 2 });
    t.emails.length = 0;
  });

  const call = (
    as: SignedIn,
    method: 'GET' | 'POST' | 'PUT' | 'DELETE',
    url: string,
    payload?: object,
  ) => t.app.inject({ method, url: `/api/v1${url}`, headers: as.headers, payload });
  const addHelper = (overrides: object = {}) =>
    call(asManager, 'POST', `/groups/${groupId}/helpers`, {
      fullName: 'Jamie Helper',
      callsign: 'N0HLP',
      mobilePhone: '(555) 010-0199',
      notes: 'Brings the canopy.',
      gear: [{ categoryId: battery, description: 'Deep-cycle battery', quantity: 2 }],
      ...overrides,
    });

  it('FR-11.8 FR-11.9 Group Managers keep helpers; members see them; others don’t', async () => {
    const made = await addHelper();
    expect(made.statusCode, made.body).toBe(201);
    const listed = (await call(asMember, 'GET', `/groups/${groupId}/helpers`)).json().helpers;
    expect(listed).toEqual([
      expect.objectContaining({
        fullName: 'Jamie Helper',
        callsign: 'N0HLP',
        gear: [expect.objectContaining({ quantity: 2, description: 'Deep-cycle battery' })],
      }),
    ]);
    expect((await call(asOutsider, 'GET', `/groups/${groupId}/helpers`)).statusCode).toBe(403);
    expect(
      (
        await call(asMember, 'POST', `/groups/${groupId}/helpers`, {
          fullName: 'Xen Helper',
          mobilePhone: '',
          notes: '',
        })
      ).statusCode,
    ).toBe(403);
    // A member's callsign can't be a helper's.
    const clash = await addHelper({ fullName: 'Someone', callsign: manager.callsign });
    expect(clash.statusCode).toBe(409);
    expect(clash.json().error.fields).toHaveProperty('callsign');
  });

  it('FR-11.10 FR-11.11 a helper fills a slot, brings gear, and shows on the schedule as not on HamComms', async () => {
    const helperId = (await addHelper()).json().id;
    const candidates = (
      await call(asManager, 'GET', `/events/${event.id}/stations/${station.id}/candidates`)
    ).json();
    expect(candidates.helpers).toEqual([
      expect.objectContaining({
        helperId,
        fullName: 'Jamie Helper',
        gearMatches: [expect.any(String)],
      }),
    ]);
    const assigned = await call(asManager, 'POST', `/events/${event.id}/assignments`, {
      stationId: station.id,
      helperId,
    });
    expect(assigned.statusCode, assigned.body).toBe(201);
    expect(t.emails).toHaveLength(0); // helpers get no email

    // The one slot is full now: assigning more overstaffs it, after confirming (FR-11.15).
    const full = await call(asManager, 'POST', `/events/${event.id}/assignments`, {
      stationId: station.id,
      userId: manager.id,
    });
    expect(full.json().error.code).toBe('ASSIGNMENT_WARNINGS');
    expect(full.json().error.message).toContain('(1 of 1 on duty)');

    const staffing = (await call(asManager, 'GET', `/events/${event.id}/staffing`)).json();
    const s = staffing.stations[0];
    expect(s.assignments[0]).toMatchObject({
      userId: null,
      fullName: 'Jamie Helper',
      phone: '(555) 010-0199',
      helper: { id: helperId, notes: 'Brings the canopy.', gear: ['2 × Deep-cycle battery'] },
    });
    expect(s.gearCoverage[0]).toMatchObject({ required: 2, offered: 2 });

    // An assigned operator outside the group sees the name, not the phone, notes or gear.
    const other = await createUser(t.db, { fullName: 'Quinn Operator' });
    const second = await createStation(t.db, event.id, { number: 2, name: 'Lookout' });
    await t.db.insert(assignments).values({
      eventId: event.id,
      stationId: second.id,
      userId: other.id,
      startsAt: second.opensAt,
      endsAt: second.closesAt,
    });
    const schedule = (
      await call(await signIn(t.app, other.email), 'GET', `/events/${event.id}/schedule`)
    ).json();
    const ridge = schedule.stations.find((x: { id: string }) => x.id === station.id);
    expect(ridge.operators[0]).toMatchObject({
      fullName: 'Jamie Helper',
      callsign: 'N0HLP',
      phone: null,
      helper: { id: helperId, notes: null, gear: null },
    });
  });

  it('FR-11.10 a helper’s shift follows the station’s new hours, and counts for its slots', async () => {
    const helperId = (await addHelper()).json().id;
    await call(asManager, 'POST', `/events/${event.id}/assignments`, {
      stationId: station.id,
      helperId,
    });
    const edit = (changes: object) =>
      call(asManager, 'PUT', `/events/${event.id}/stations/${station.id}`, {
        number: station.number,
        name: station.name,
        location: null,
        latitude: null,
        longitude: null,
        opensAt: '2027-06-14T07:00', // the station was 06:00–14:00 (America/Denver)
        closesAt: '2027-06-14T13:00',
        slots: 1,
        notes: null,
        isNetControl: false,
        isMobile: false,
        requiredGear: [],
        ...changes,
      });
    const saved = await edit({});
    expect(saved.statusCode, saved.body).toBe(200);
    const [shift] = (await call(asManager, 'GET', `/events/${event.id}/staffing`)).json()
      .stations[0].assignments;
    expect([shift.startsAt, shift.endsAt]).toEqual([
      '2027-06-14T13:00:00.000Z',
      '2027-06-14T19:00:00.000Z',
    ]);
  });

  it('FR-11.13 removing a helper keeps past work as history and drops their contact details', async () => {
    const helperId = (await addHelper()).json().id;
    const past = await createEvent(t.db, 'Last Year', manager.id, {
      startDate: '2020-06-14',
      endDate: '2020-06-14',
    });
    const pastStation = await createStation(t.db, past.id, {
      opensAt: new Date('2020-06-14T12:00:00Z'),
      closesAt: new Date('2020-06-14T20:00:00Z'),
    });
    await t.db.insert(assignments).values({
      eventId: past.id,
      stationId: pastStation.id,
      helperId,
      startsAt: pastStation.opensAt,
      endsAt: pastStation.closesAt,
      attendance: 'worked',
    });
    expect(
      (await call(asManager, 'DELETE', `/groups/${groupId}/helpers/${helperId}`)).statusCode,
    ).toBe(200);
    expect((await call(asMember, 'GET', `/groups/${groupId}/helpers`)).json().helpers).toEqual([]);
    const [row] = await t.db.select().from(helpers).where(eq(helpers.id, helperId));
    expect(row).toMatchObject({ mobilePhone: null, notes: null, fullName: 'Jamie Helper' });
    const history = (
      await call(asMember, 'GET', `/groups/${groupId}/helpers/${helperId}/history`)
    ).json();
    expect(history.entries).toEqual([
      expect.objectContaining({ eventName: 'Last Year', attendance: 'worked' }),
    ]);
  });

  it('FR-14.7 a new member with a helper’s callsign gets their recent history once a Group Manager confirms', async () => {
    const helperId = (await addHelper()).json().id;
    const recent = await createEvent(t.db, 'Last Month', manager.id, {
      startDate: new Date(Date.now() - 20 * 86_400_000).toISOString().slice(0, 10),
      endDate: new Date(Date.now() - 20 * 86_400_000).toISOString().slice(0, 10),
    });
    const recentStation = await createStation(t.db, recent.id);
    await t.db.insert(assignments).values({
      eventId: recent.id,
      stationId: recentStation.id,
      helperId,
      startsAt: recentStation.opensAt,
      endsAt: recentStation.closesAt,
      attendance: 'worked',
    });

    // Jamie joins with the helper's callsign.
    const admin = await signIn(t.app, (await createUser(t.db, { isAdmin: true })).email);
    await call(admin, 'POST', '/invitations', { emails: ['jamie@example.org'], role: 'operator' });
    const token = tokenFromEmail(t.emails.at(-1));
    t.emails.length = 0;
    const accepted = await t.app.inject({
      method: 'POST',
      url: '/api/v1/invitations/accept',
      payload: {
        token,
        password: 'a-good-long-password',
        fullName: 'Jamie Helper',
        callsign: 'N0HLP',
        mobilePhone: '(555) 010-0198',
        tshirtSize: 'L',
        termsVersion: 1,
      },
    });
    expect(accepted.statusCode, accepted.body).toBe(201);
    const jamieId = accepted.json().user.id;
    // The group's managers are asked; the new member isn't told.
    expect(t.emails.map((e) => e.to)).toContain(manager.email);
    expect(t.emails.map((e) => e.to)).not.toContain('jamie@example.org');
    expect(
      (await call(asMember, 'GET', `/groups/${groupId}/helper-matches`)).json().matches,
    ).toEqual([]);

    const [match] = (await call(asManager, 'GET', `/groups/${groupId}/helper-matches`)).json()
      .matches;
    expect(match).toMatchObject({ helper: { id: helperId }, member: { id: jamieId } });
    const confirmed = await call(
      asManager,
      'POST',
      `/groups/${groupId}/helper-matches/${match.id}`,
      {
        confirm: true,
      },
    );
    expect(confirmed.json()).toEqual({ moved: 1 });
    const [moved] = await t.db.select().from(assignments).where(eq(assignments.eventId, recent.id));
    expect(moved).toMatchObject({ userId: jamieId, helperId: null });
    expect((await call(asManager, 'GET', `/groups/${groupId}/helpers`)).json().helpers).toEqual([]);
  });
});
