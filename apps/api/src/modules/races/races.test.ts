import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  createRace,
  createStation,
  createTestApp,
  createUser,
  giveRaceRole,
  resetDatabase,
  signIn,
  type SignedIn,
  type TestContext,
} from '../../../test/helpers.ts';
import type { Race } from '../../db/schema/index.ts';

describe('races (FR-4)', () => {
  let t: TestContext;
  let race: Race;
  let other: Race;
  let admin: SignedIn;
  let coordinator: SignedIn;
  let operator: SignedIn;
  let organizer: SignedIn;
  let coordinatorId: string;
  let organizerId: string;

  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(async () => t.close());
  beforeEach(async () => {
    await resetDatabase();
    race = await createRace(t.db, 'Ridgeline 100K');
    other = await createRace(t.db, 'Canyon 50');
    const coord = await createUser(t.db, { fullName: 'Casey Coordinator', contactSharing: false });
    const org = await createUser(t.db, { kind: 'organizer', fullName: 'Oakley Organizer' });
    coordinatorId = coord.id;
    organizerId = org.id;
    await giveRaceRole(t.db, coord.id, race.id, 'coordinator');
    await giveRaceRole(t.db, org.id, race.id, 'organizer');
    admin = await signIn(t.app, (await createUser(t.db, { isAdmin: true })).email);
    coordinator = await signIn(t.app, coord.email);
    operator = await signIn(t.app, (await createUser(t.db)).email);
    organizer = await signIn(t.app, org.email);
  });

  const request = (
    as: SignedIn,
    method: 'GET' | 'POST' | 'PUT' | 'DELETE',
    url: string,
    payload?: object,
  ) => t.app.inject({ method, url: `/api/v1${url}`, headers: as.headers, payload });

  const details = {
    name: 'Ridgeline 100K',
    startDate: '2027-06-14',
    endDate: '2027-06-15',
    timeZone: 'America/Denver',
    venue: 'Ridgeline Trailhead',
    trackingSystem: 'Paper logs',
    status: 'open',
  };

  it('FR-4.1 FR-4.3 FR-4.4 FR-4.6 an Administrator creates a multi-day race', async () => {
    const res = await request(admin, 'POST', '/races', { ...details, name: 'High Desert 200' });
    expect(res.statusCode).toBe(201);
    const detail = (await request(admin, 'GET', `/races/${res.json().id}`)).json().race;
    expect(detail).toMatchObject({
      name: 'High Desert 200',
      startDate: '2027-06-14',
      endDate: '2027-06-15',
      venue: 'Ridgeline Trailhead',
      trackingSystem: 'Paper logs',
      status: 'open',
      stationCount: 0,
      permissions: { manage: true, administer: true, linkOrganizers: true },
    });
  });

  it('FR-1.7 only Administrators create and delete races', async () => {
    expect((await request(coordinator, 'POST', '/races', details)).statusCode).toBe(403);
    expect((await request(coordinator, 'DELETE', `/races/${race.id}`)).statusCode).toBe(403);
    expect((await request(admin, 'DELETE', `/races/${race.id}`)).statusCode).toBe(200);
    expect((await request(admin, 'GET', `/races/${race.id}`)).statusCode).toBe(404);
  });

  it('rejects a race that ends before it starts, or an unknown time zone', async () => {
    const res = await request(admin, 'POST', '/races', { ...details, endDate: '2027-06-13' });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.fields).toHaveProperty('endDate');
    const zone = await request(admin, 'POST', '/races', { ...details, timeZone: 'Moon/Base' });
    expect(zone.json().error.fields).toHaveProperty('timeZone');
  });

  it('FR-4.2 FR-1.6 a Coordinator edits their own race only', async () => {
    expect((await request(coordinator, 'PUT', `/races/${race.id}`, details)).statusCode).toBe(200);
    expect((await request(coordinator, 'PUT', `/races/${other.id}`, details)).statusCode).toBe(403);
    expect((await request(operator, 'PUT', `/races/${race.id}`, details)).statusCode).toBe(403);
    expect((await request(organizer, 'PUT', `/races/${race.id}`, details)).statusCode).toBe(403);
  });

  it('FR-4.1 only an Administrator cancels a race', async () => {
    const cancel = { ...details, status: 'cancelled' };
    const res = await request(coordinator, 'PUT', `/races/${race.id}`, cancel);
    expect(res.statusCode).toBe(403);
    expect(res.json().error.fields).toHaveProperty('status');
    expect((await request(admin, 'PUT', `/races/${race.id}`, cancel)).statusCode).toBe(200);
    // The Coordinator can still edit the cancelled race, but not bring it back.
    expect((await request(coordinator, 'PUT', `/races/${race.id}`, cancel)).statusCode).toBe(200);
    expect((await request(coordinator, 'PUT', `/races/${race.id}`, details)).statusCode).toBe(403);
  });

  it('FR-4.9 operators see every race; Race Organizers only their linked races', async () => {
    const names = async (as: SignedIn) =>
      (await request(as, 'GET', '/races')).json().races.map((r: { name: string }) => r.name);
    expect(await names(operator)).toEqual(['Canyon 50', 'Ridgeline 100K']);
    expect(await names(organizer)).toEqual(['Ridgeline 100K']);
    expect((await request(organizer, 'GET', `/races/${other.id}`)).statusCode).toBe(404);
  });

  it('lists station and slot totals and the viewer’s roles', async () => {
    await createStation(t.db, race.id, { number: 1, slots: 2 });
    await createStation(t.db, race.id, { number: 2, slots: 3 });
    const [ridgeline] = (await request(coordinator, 'GET', '/races'))
      .json()
      .races.filter((r: { id: string }) => r.id === race.id);
    expect(ridgeline).toMatchObject({ stationCount: 2, slotCount: 5, myRoles: ['coordinator'] });
  });

  describe('role holders and contact visibility', () => {
    it('FR-1.11 Race Organizers see their race’s Coordinators’ contact details', async () => {
      const detail = (await request(organizer, 'GET', `/races/${race.id}`)).json().race;
      expect(detail.coordinators).toEqual([
        expect.objectContaining({ fullName: 'Casey Coordinator', email: expect.any(String) }),
      ]);
      expect(detail.organizers).toEqual([]);
      expect(detail.permissions).toEqual({
        manage: false,
        administer: false,
        linkOrganizers: false,
        // Organizers see staffing and the team, read-only (FR-11, FR-12.2).
        viewStaffing: true,
        viewTeam: true,
      });
    });

    it('TR-5.11 operators don’t get a Coordinator’s hidden contact details', async () => {
      const detail = (await request(operator, 'GET', `/races/${race.id}`)).json().race;
      expect(detail.coordinators[0]).not.toHaveProperty('email');
      expect(detail.coordinators[0]).not.toHaveProperty('mobilePhone');
    });

    it('FR-1.5 FR-1.12 an Administrator appoints a Coordinator, who is told about contact visibility', async () => {
      const op = await createUser(t.db, { fullName: 'Parker Operator' });
      const res = await request(admin, 'PUT', `/races/${other.id}/coordinators/${op.id}`);
      expect(res.statusCode).toBe(200);
      const email = t.emails.at(-1)!;
      expect(email.to).toBe(op.email);
      expect(email.subject).toContain('Canyon 50');
      expect(email.text).toContain('visible to the race’s Race Organizers');

      const detail = (await request(admin, 'GET', `/races/${other.id}`)).json().race;
      expect(detail.coordinators.map((c: { id: string }) => c.id)).toEqual([op.id]);

      await request(admin, 'DELETE', `/races/${other.id}/coordinators/${op.id}`);
      expect((await request(admin, 'GET', `/races/${other.id}`)).json().race.coordinators).toEqual(
        [],
      );
    });

    it('FR-1.7 Coordinators can’t appoint Coordinators; organizers can’t be Coordinators', async () => {
      const op = await createUser(t.db);
      expect(
        (await request(coordinator, 'PUT', `/races/${race.id}/coordinators/${op.id}`)).statusCode,
      ).toBe(403);
      expect(
        (await request(admin, 'PUT', `/races/${race.id}/coordinators/${organizerId}`)).statusCode,
      ).toBe(400);
    });

    it('FR-3.11 a Coordinator links and unlinks Race Organizer accounts for their race', async () => {
      const org = await createUser(t.db, { kind: 'organizer', fullName: 'Morgan Organizer' });
      const accounts = (await request(coordinator, 'GET', `/races/${race.id}/organizer-accounts`))
        .json()
        .accounts.map((a: { fullName: string }) => a.fullName);
      expect(accounts).toEqual(['Morgan Organizer', 'Oakley Organizer']);

      expect(
        (await request(coordinator, 'PUT', `/races/${race.id}/organizers/${org.id}`)).statusCode,
      ).toBe(200);
      let detail = (await request(coordinator, 'GET', `/races/${race.id}`)).json().race;
      expect(detail.organizers.map((o: { fullName: string }) => o.fullName)).toEqual([
        'Morgan Organizer',
        'Oakley Organizer',
      ]);

      await request(coordinator, 'DELETE', `/races/${race.id}/organizers/${org.id}`);
      detail = (await request(coordinator, 'GET', `/races/${race.id}`)).json().race;
      expect(detail.organizers).toHaveLength(1);

      // Not for other races, and operators can't be linked as organizers.
      expect(
        (await request(coordinator, 'PUT', `/races/${other.id}/organizers/${org.id}`)).statusCode,
      ).toBe(403);
      expect(
        (await request(coordinator, 'PUT', `/races/${race.id}/organizers/${coordinatorId}`))
          .statusCode,
      ).toBe(400);
    });
  });

  describe('organizer contacts (FR-4.5)', () => {
    const contact = {
      name: 'Riley Race-Director',
      phone: '(555) 010-0150',
      email: 'director@example.org',
      notes: 'Race director',
      userId: null,
    };

    it('race managers add, change and remove contacts; everyone who can see the race sees them', async () => {
      const res = await request(coordinator, 'POST', `/races/${race.id}/contacts`, contact);
      expect(res.statusCode).toBe(201);
      const id = res.json().id;
      await request(coordinator, 'PUT', `/races/${race.id}/contacts/${id}`, {
        ...contact,
        userId: organizerId,
      });
      const seen = (await request(operator, 'GET', `/races/${race.id}`)).json().race.contacts;
      expect(seen).toEqual([{ id, ...contact, userId: organizerId }]);

      expect(
        (await request(operator, 'POST', `/races/${race.id}/contacts`, contact)).statusCode,
      ).toBe(403);
      await request(coordinator, 'DELETE', `/races/${race.id}/contacts/${id}`);
      expect((await request(operator, 'GET', `/races/${race.id}`)).json().race.contacts).toEqual(
        [],
      );
    });

    it('links a contact only to a Race Organizer account', async () => {
      const res = await request(coordinator, 'POST', `/races/${race.id}/contacts`, {
        ...contact,
        userId: coordinatorId,
      });
      expect(res.statusCode).toBe(400);
    });
  });

  describe('documentation and guidelines (FR-4.7, FR-4.8)', () => {
    it('TR-5.15 sanitizes the HTML before storing it', async () => {
      const res = await request(coordinator, 'PUT', `/races/${race.id}/documents/guidelines`, {
        html: '<h2>Check-in</h2><p onclick="steal()">Arrive by <strong>05:30</strong>.</p><script>alert(1)</script><img src="https://evil.example/x.png"><a href="javascript:alert(1)">bad</a><a href="https://example.org/map">map</a>',
      });
      expect(res.statusCode).toBe(200);
      const { guidelines } = (await request(operator, 'GET', `/races/${race.id}/documents`)).json();
      expect(guidelines).toBe(
        '<h2>Check-in</h2><p>Arrive by <strong>05:30</strong>.</p><a rel="noopener noreferrer nofollow">bad</a><a href="https://example.org/map" rel="noopener noreferrer nofollow">map</a>',
      );
    });

    it('only race managers edit them; Race Organizers can read them', async () => {
      const html = { html: '<p>Bring water.</p>' };
      expect(
        (await request(operator, 'PUT', `/races/${race.id}/documents/documentation`, html))
          .statusCode,
      ).toBe(403);
      await request(admin, 'PUT', `/races/${race.id}/documents/documentation`, html);
      const docs = (await request(organizer, 'GET', `/races/${race.id}/documents`)).json();
      expect(docs).toEqual({ documentation: '<p>Bring water.</p>', guidelines: '' });
    });
  });

  it('FR-4.10 an Administrator copies a race to a new date, with stations, gear, contacts and documents', async () => {
    const categories = (await request(admin, 'GET', '/gear-categories')).json().categories;
    const battery = categories.find((c: { name: string }) => c.name === 'Battery');
    await request(admin, 'PUT', `/races/${race.id}`, { ...details, name: race.name });
    await request(admin, 'PUT', `/races/${race.id}/documents/documentation`, {
      html: '<p>Course notes</p>',
    });
    await request(admin, 'POST', `/races/${race.id}/contacts`, {
      name: 'Riley Race-Director',
      phone: null,
      email: null,
      notes: null,
      userId: organizerId,
    });
    await request(admin, 'POST', `/races/${race.id}/stations`, {
      number: 4,
      name: 'Ridge Top',
      location: 'Mile 18',
      latitude: null,
      longitude: null,
      opensAt: '2027-06-14T06:00',
      closesAt: '2027-06-15T02:00',
      slots: 2,
      notes: null,
      isNetControl: true,
      requiredGear: [{ categoryId: battery.id, quantity: 2, notes: null }],
    });
    await request(admin, 'POST', `/races/${race.id}/frequencies`, {
      name: 'Course net',
      priority: 'primary',
      kind: 'simplex',
      mode: 'fm',
      frequency: '146.520',
      offset: null,
      toneMode: 'none',
      ctcss: null,
      dcsCode: null,
      callsign: null,
      notes: null,
    });

    const res = await request(admin, 'POST', `/races/${race.id}/copy`, {
      name: 'Ridgeline 100K 2028',
      startDate: '2028-06-12',
    });
    expect(res.statusCode).toBe(201);
    const id = res.json().id;
    const copy = (await request(admin, 'GET', `/races/${id}`)).json().race;
    expect(copy).toMatchObject({
      name: 'Ridgeline 100K 2028',
      startDate: '2028-06-12',
      endDate: '2028-06-13',
      status: 'planned',
      venue: 'Ridgeline Trailhead',
      coordinators: [],
    });
    // Contacts are copied without their account link: organizer access is granted per race.
    expect(copy.contacts).toEqual([expect.objectContaining({ name: 'Riley Race-Director' })]);
    expect((await request(admin, 'GET', `/races/${id}/frequencies`)).json().frequencies).toEqual([
      expect.objectContaining({ name: 'Course net', frequencyHz: 146_520_000 }),
    ]);
    const [station] = (await request(admin, 'GET', `/races/${id}/stations`)).json().stations;
    expect(station).toMatchObject({
      number: 4,
      isNetControl: true,
      // Same wall-clock times, 364 days later (06:00 MDT = 12:00 UTC).
      opensAt: '2028-06-12T12:00:00.000Z',
      closesAt: '2028-06-13T08:00:00.000Z',
      requiredGear: [expect.objectContaining({ categoryName: 'Battery', quantity: 2 })],
    });
    expect((await request(admin, 'GET', `/races/${id}/documents`)).json().documentation).toBe(
      '<p>Course notes</p>',
    );
    expect(
      (
        await request(coordinator, 'POST', `/races/${race.id}/copy`, {
          name: 'x',
          startDate: '2028-01-01',
        })
      ).statusCode,
    ).toBe(403);
  });
});
