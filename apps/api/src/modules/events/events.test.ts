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
  OTHER_EVENT_TYPE,
  type TestContext,
} from '../../../test/helpers.ts';
import { eq } from 'drizzle-orm';
import { assignments, auditLog, events, invitations, type Event } from '../../db/schema/index.ts';

describe('events (FR-4)', () => {
  let t: TestContext;
  let event: Event;
  let other: Event;
  /** The Event Administrator who owns both events (FR-1.18). */
  let owner: SignedIn;
  let ownerId: string;
  /** A system Administrator, who manages neither event (FR-1.19). */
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
    const ownerUser = await createUser(t.db, { isEventAdmin: true, fullName: 'Ellis Eventadmin' });
    ownerId = ownerUser.id;
    event = await createEvent(t.db, 'Ridgeline 100K', ownerId);
    other = await createEvent(t.db, 'Canyon 50', ownerId);
    const coord = await createUser(t.db, { fullName: 'Casey Coordinator', contactSharing: false });
    const org = await createUser(t.db, { kind: 'organizer', fullName: 'Oakley Organizer' });
    coordinatorId = coord.id;
    organizerId = org.id;
    await giveEventRole(t.db, coord.id, event.id, 'coordinator');
    await giveEventRole(t.db, org.id, event.id, 'organizer');
    owner = await signIn(t.app, ownerUser.email);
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
    trackingMethod: 'Paper logs',
    eventTypeId: OTHER_EVENT_TYPE,
    status: 'open',
  };

  it('FR-4.1 FR-4.3 FR-4.4 FR-4.6 an Event Administrator creates a multi-day event, which they own', async () => {
    const res = await request(owner, 'POST', '/events', { ...details, name: 'High Desert 200' });
    expect(res.statusCode).toBe(201);
    const detail = (await request(owner, 'GET', `/events/${res.json().id}`)).json().event;
    expect(detail.owner).toMatchObject({ id: ownerId, fullName: 'Ellis Eventadmin' });
    expect(detail.myRoles).toEqual(['owner']);
    expect(detail).toMatchObject({
      name: 'High Desert 200',
      startDate: '2027-06-14',
      endDate: '2027-06-15',
      venue: 'Ridgeline Trailhead',
      trackingMethod: 'Paper logs',
      eventTypeId: OTHER_EVENT_TYPE,
      status: 'open',
      stationCount: 0,
      permissions: {
        manage: true,
        administer: true,
        linkOrganizers: true,
        archive: true,
        transfer: true,
        suspend: false,
      },
    });
  });

  it('FR-1.7 FR-1.18 only Event Administrators and Administrators create events, and only the owner deletes one', async () => {
    expect((await request(coordinator, 'POST', '/events', details)).statusCode).toBe(403);
    expect((await request(operator, 'POST', '/events', details)).statusCode).toBe(403);
    expect((await request(coordinator, 'DELETE', `/events/${event.id}`)).statusCode).toBe(403);
    expect((await request(admin, 'DELETE', `/events/${event.id}`)).statusCode).toBe(403);
    const stranger = await signIn(t.app, (await createUser(t.db, { isEventAdmin: true })).email);
    expect((await request(stranger, 'DELETE', `/events/${event.id}`)).statusCode).toBe(403);
    expect((await request(owner, 'DELETE', `/events/${event.id}`)).statusCode).toBe(200);
    expect((await request(owner, 'GET', `/events/${event.id}`)).statusCode).toBe(404);
  });

  it('FR-1.20 an Administrator creates events and runs the ones they own, without upgrading', async () => {
    const res = await request(admin, 'POST', '/events', { ...details, name: 'County SET' });
    expect(res.statusCode).toBe(201);
    const detail = (await request(admin, 'GET', `/events/${res.json().id}`)).json().event;
    expect(detail.myRoles).toEqual(['owner']);
    expect(detail.permissions).toMatchObject({ manage: true, administer: true, suspend: true });
    expect((await request(admin, 'GET', '/auth/session')).json().user).toMatchObject({
      isAdmin: true,
      isEventAdmin: true,
    });
    // Someone else's event is still theirs to run (FR-1.19).
    expect((await request(admin, 'PUT', `/events/${event.id}`, details)).statusCode).toBe(403);
  });

  it('FR-1.18 FR-1.19 another Event Administrator can’t change the event; an Administrator sees it but doesn’t edit it', async () => {
    const stranger = await signIn(t.app, (await createUser(t.db, { isEventAdmin: true })).email);
    expect((await request(stranger, 'PUT', `/events/${event.id}`, details)).statusCode).toBe(403);
    const seen = await request(admin, 'GET', `/events/${event.id}`);
    expect(seen.statusCode).toBe(200);
    expect(seen.json().event.permissions).toMatchObject({
      manage: false,
      administer: false,
      transfer: true,
      suspend: true,
      viewStaffing: true,
    });
    expect((await request(admin, 'PUT', `/events/${event.id}`, details)).statusCode).toBe(403);
    expect(
      (
        await request(admin, 'PUT', `/events/${event.id}/documents/documentation`, {
          html: '<p>x</p>',
        })
      ).statusCode,
    ).toBe(403);
  });

  it('rejects an event that ends before it starts, or an unknown time zone', async () => {
    const res = await request(owner, 'POST', '/events', { ...details, endDate: '2027-06-13' });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.fields).toHaveProperty('endDate');
    const zone = await request(owner, 'POST', '/events', { ...details, timeZone: 'Moon/Base' });
    expect(zone.json().error.fields).toHaveProperty('timeZone');
  });

  it('FR-4.2 FR-1.6 a Coordinator edits their own event only', async () => {
    expect((await request(coordinator, 'PUT', `/events/${event.id}`, details)).statusCode).toBe(
      200,
    );
    expect((await request(coordinator, 'PUT', `/events/${other.id}`, details)).statusCode).toBe(
      403,
    );
    expect((await request(operator, 'PUT', `/events/${event.id}`, details)).statusCode).toBe(403);
    expect((await request(organizer, 'PUT', `/events/${event.id}`, details)).statusCode).toBe(403);
  });

  it('FR-4.1 FR-1.7 only the event’s Event Administrator cancels it', async () => {
    const cancel = { ...details, status: 'cancelled' };
    const res = await request(coordinator, 'PUT', `/events/${event.id}`, cancel);
    expect(res.statusCode).toBe(403);
    expect(res.json().error.fields).toHaveProperty('status');
    expect((await request(owner, 'PUT', `/events/${event.id}`, cancel)).statusCode).toBe(200);
    // The Coordinator can still edit the cancelled event, but not bring it back.
    expect((await request(coordinator, 'PUT', `/events/${event.id}`, cancel)).statusCode).toBe(200);
    expect((await request(coordinator, 'PUT', `/events/${event.id}`, details)).statusCode).toBe(
      403,
    );
  });

  it('FR-4.24 the status changes on its own, under the same rules as editing', async () => {
    const status = (as: SignedIn, value: string) =>
      request(as, 'PUT', `/events/${event.id}/status`, { status: value });
    const stored = async () =>
      (await t.db.select({ status: events.status }).from(events).where(eq(events.id, event.id)))[0]!
        .status;
    expect((await status(operator, 'open')).statusCode).toBe(403);
    expect((await status(organizer, 'open')).statusCode).toBe(403);
    expect((await status(admin, 'open')).statusCode).toBe(403);
    expect((await status(coordinator, 'open')).statusCode).toBe(200);
    expect(await stored()).toBe('open');
    const [entry] = await t.db.select().from(auditLog).where(eq(auditLog.entityId, event.id));
    expect(entry).toMatchObject({
      action: 'update',
      changes: { status: [expect.any(String), 'open'] },
    });

    // FR-4.1: only the Event Administrator cancels, and brings it back.
    const refused = await status(coordinator, 'cancelled');
    expect(refused.statusCode).toBe(403);
    expect(refused.json().error.fields).toHaveProperty('status');

    // FR-11.6: assigned operators are told it was cancelled.
    const station = await createStation(t.db, event.id);
    const worker = await createUser(t.db, { fullName: 'Parker Operator' });
    await t.db.insert(assignments).values({
      eventId: event.id,
      stationId: station.id,
      userId: worker.id,
      startsAt: station.opensAt,
      endsAt: station.closesAt,
    });
    expect((await status(owner, 'cancelled')).statusCode).toBe(200);
    const told = t.emails.filter((e) => e.to === worker.email);
    expect(told.at(-1)?.text).toContain('The event has been cancelled.');
    expect((await status(coordinator, 'planned')).statusCode).toBe(403);
    expect((await status(owner, 'planned')).statusCode).toBe(200);
    expect(await stored()).toBe('planned');
  });

  it('FR-4.9 operators see every event; Event Organizers only their linked events', async () => {
    const names = async (as: SignedIn) =>
      (await request(as, 'GET', '/events')).json().events.map((r: { name: string }) => r.name);
    expect(await names(operator)).toEqual(['Canyon 50', 'Ridgeline 100K']);
    expect(await names(organizer)).toEqual(['Ridgeline 100K']);
    expect((await request(organizer, 'GET', `/events/${other.id}`)).statusCode).toBe(404);
  });

  it('lists station and slot totals and the viewer’s roles', async () => {
    await createStation(t.db, event.id, { number: 1, slots: 2 });
    await createStation(t.db, event.id, { number: 2, slots: 3 });
    const [ridgeline] = (await request(coordinator, 'GET', '/events'))
      .json()
      .events.filter((r: { id: string }) => r.id === event.id);
    expect(ridgeline).toMatchObject({ stationCount: 2, slotCount: 5, myRoles: ['coordinator'] });
  });

  describe('role holders and contact visibility', () => {
    it('FR-1.11 Event Organizers see their event’s Coordinators’ contact details', async () => {
      const detail = (await request(organizer, 'GET', `/events/${event.id}`)).json().event;
      expect(detail.coordinators).toEqual([
        expect.objectContaining({ fullName: 'Casey Coordinator', email: expect.any(String) }),
      ]);
      expect(detail.organizers).toEqual([]);
      expect(detail.permissions).toEqual({
        manage: false,
        administer: false,
        linkOrganizers: false,
        archive: false,
        transfer: false,
        suspend: false,
        // Organizers see staffing and the team, read-only (FR-11, FR-12.2).
        viewStaffing: true,
        viewTeam: true,
      });
    });

    it('TR-5.11 operators don’t get a Coordinator’s hidden contact details', async () => {
      const detail = (await request(operator, 'GET', `/events/${event.id}`)).json().event;
      expect(detail.coordinators[0]).not.toHaveProperty('email');
      expect(detail.coordinators[0]).not.toHaveProperty('mobilePhone');
    });

    it('FR-1.5 FR-1.12 the Event Administrator appoints a Coordinator, who is told about contact visibility', async () => {
      const op = await createUser(t.db, { fullName: 'Parker Operator' });
      const res = await request(owner, 'PUT', `/events/${other.id}/coordinators/${op.id}`);
      expect(res.statusCode).toBe(200);
      const email = t.emails.at(-1)!;
      expect(email.to).toBe(op.email);
      expect(email.subject).toContain('Canyon 50');
      expect(email.text).toContain('visible to the event’s Event Organizers');

      const detail = (await request(owner, 'GET', `/events/${other.id}`)).json().event;
      expect(detail.coordinators.map((c: { id: string }) => c.id)).toEqual([op.id]);

      await request(owner, 'DELETE', `/events/${other.id}/coordinators/${op.id}`);
      expect(
        (await request(owner, 'GET', `/events/${other.id}`)).json().event.coordinators,
      ).toEqual([]);
    });

    it('FR-1.5 appoints a Coordinator by callsign', async () => {
      await createUser(t.db, { fullName: 'Quinn Operator', callsign: 'N3OPB' });
      const res = await request(owner, 'POST', `/events/${other.id}/coordinators`, {
        callsign: ' n3opb ',
      });
      expect(res.json()).toEqual({ fullName: 'Quinn Operator' });
      const missing = await request(owner, 'POST', `/events/${other.id}/coordinators`, {
        callsign: 'N0NONE',
      });
      expect(missing.statusCode).toBe(404);
      expect(missing.json().error.fields).toHaveProperty('callsign');
      expect(
        (
          await request(coordinator, 'POST', `/events/${event.id}/coordinators`, {
            callsign: 'N3OPB',
          })
        ).statusCode,
      ).toBe(403);
    });

    it('FR-1.7 Coordinators can’t appoint Coordinators; organizers can’t be Coordinators', async () => {
      const op = await createUser(t.db);
      expect(
        (await request(coordinator, 'PUT', `/events/${event.id}/coordinators/${op.id}`)).statusCode,
      ).toBe(403);
      expect(
        (await request(owner, 'PUT', `/events/${event.id}/coordinators/${organizerId}`)).statusCode,
      ).toBe(400);
    });

    it('FR-3.11 a Coordinator links and unlinks Event Organizer accounts for their event', async () => {
      const org = await createUser(t.db, { kind: 'organizer', fullName: 'Morgan Organizer' });
      const listed = async () =>
        (await request(coordinator, 'GET', `/events/${event.id}/organizer-accounts`))
          .json()
          .accounts.map((a: { fullName: string }) => a.fullName);
      // Only organizers they already work with are offered, or can be linked.
      expect(await listed()).toEqual(['Oakley Organizer']);
      expect(
        (await request(coordinator, 'PUT', `/events/${event.id}/organizers/${org.id}`)).statusCode,
      ).toBe(404);
      await t.db.insert(invitations).values({
        email: org.email,
        role: 'organizer',
        tokenHash: 'accepted-organizer-invitation',
        invitedBy: coordinatorId,
        expiresAt: new Date(),
        acceptedAt: new Date(),
        acceptedUserId: org.id,
      });
      expect(await listed()).toEqual(['Morgan Organizer', 'Oakley Organizer']);

      expect(
        (await request(coordinator, 'PUT', `/events/${event.id}/organizers/${org.id}`)).statusCode,
      ).toBe(200);
      let detail = (await request(coordinator, 'GET', `/events/${event.id}`)).json().event;
      expect(detail.organizers.map((o: { fullName: string }) => o.fullName)).toEqual([
        'Morgan Organizer',
        'Oakley Organizer',
      ]);

      await request(coordinator, 'DELETE', `/events/${event.id}/organizers/${org.id}`);
      detail = (await request(coordinator, 'GET', `/events/${event.id}`)).json().event;
      expect(detail.organizers).toHaveLength(1);

      // Not for other events, and operators can't be linked as organizers.
      expect(
        (await request(coordinator, 'PUT', `/events/${other.id}/organizers/${org.id}`)).statusCode,
      ).toBe(403);
      expect(
        (await request(coordinator, 'PUT', `/events/${event.id}/organizers/${coordinatorId}`))
          .statusCode,
      ).toBe(400);
    });
  });

  describe('organizer contacts (FR-4.5)', () => {
    const contact = {
      name: 'Riley Event-Director',
      phone: '(555) 010-0150',
      email: 'director@example.org',
      notes: 'Event director',
      userId: null,
    };

    it('event managers add, change and remove contacts; everyone who can see the event sees them', async () => {
      const res = await request(coordinator, 'POST', `/events/${event.id}/contacts`, contact);
      expect(res.statusCode).toBe(201);
      const id = res.json().id;
      await request(coordinator, 'PUT', `/events/${event.id}/contacts/${id}`, {
        ...contact,
        userId: organizerId,
      });
      const seen = (await request(operator, 'GET', `/events/${event.id}`)).json().event.contacts;
      expect(seen).toEqual([{ id, ...contact, userId: organizerId }]);

      expect(
        (await request(operator, 'POST', `/events/${event.id}/contacts`, contact)).statusCode,
      ).toBe(403);
      await request(coordinator, 'DELETE', `/events/${event.id}/contacts/${id}`);
      expect((await request(operator, 'GET', `/events/${event.id}`)).json().event.contacts).toEqual(
        [],
      );
    });

    it('links a contact only to an Event Organizer account', async () => {
      const res = await request(coordinator, 'POST', `/events/${event.id}/contacts`, {
        ...contact,
        userId: coordinatorId,
      });
      expect(res.statusCode).toBe(400);
    });
  });

  describe('documentation and guidelines (FR-4.7, FR-4.8)', () => {
    it('TR-5.15 sanitizes the HTML before storing it', async () => {
      const res = await request(coordinator, 'PUT', `/events/${event.id}/documents/guidelines`, {
        html: '<h2>Check-in</h2><p onclick="steal()">Arrive by <strong>05:30</strong>.</p><script>alert(1)</script><img src="https://evil.example/x.png"><a href="javascript:alert(1)">bad</a><a href="https://example.org/map">map</a>',
      });
      expect(res.statusCode).toBe(200);
      const { guidelines } = (
        await request(operator, 'GET', `/events/${event.id}/documents`)
      ).json();
      expect(guidelines).toBe(
        '<h2>Check-in</h2><p>Arrive by <strong>05:30</strong>.</p><a rel="noopener noreferrer nofollow">bad</a><a href="https://example.org/map" rel="noopener noreferrer nofollow">map</a>',
      );
    });

    it('only event managers edit them; Event Organizers can read them', async () => {
      const html = { html: '<p>Bring water.</p>' };
      expect(
        (await request(operator, 'PUT', `/events/${event.id}/documents/documentation`, html))
          .statusCode,
      ).toBe(403);
      await request(owner, 'PUT', `/events/${event.id}/documents/documentation`, html);
      const docs = (await request(organizer, 'GET', `/events/${event.id}/documents`)).json();
      expect(docs).toEqual({ documentation: '<p>Bring water.</p>', guidelines: '' });
    });
  });

  it('FR-4.10 the Event Administrator copies an event to a new date, with stations, gear, contacts and documents', async () => {
    const categories = (await request(owner, 'GET', '/gear-categories')).json().categories;
    const battery = categories.find((c: { name: string }) => c.name === 'Battery');
    await request(owner, 'PUT', `/events/${event.id}`, { ...details, name: event.name });
    await request(owner, 'PUT', `/events/${event.id}/documents/documentation`, {
      html: '<p>Course notes</p>',
    });
    await request(owner, 'POST', `/events/${event.id}/contacts`, {
      name: 'Riley Event-Director',
      phone: null,
      email: null,
      notes: null,
      userId: organizerId,
    });
    await request(owner, 'POST', `/events/${event.id}/stations`, {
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
    await request(owner, 'POST', `/events/${event.id}/frequencies`, {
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

    const res = await request(owner, 'POST', `/events/${event.id}/copy`, {
      name: 'Ridgeline 100K 2028',
      startDate: '2028-06-12',
    });
    expect(res.statusCode).toBe(201);
    const id = res.json().id;
    const copy = (await request(owner, 'GET', `/events/${id}`)).json().event;
    expect(copy).toMatchObject({
      name: 'Ridgeline 100K 2028',
      startDate: '2028-06-12',
      endDate: '2028-06-13',
      // FR-4.10: a copy starts as a Draft, keeps the kind of event and remembers its original.
      status: 'draft',
      eventTypeId: OTHER_EVENT_TYPE,
      venue: 'Ridgeline Trailhead',
      coordinators: [],
      earlierYears: [{ id: event.id, name: 'Ridgeline 100K', startDate: event.startDate }],
    });
    // Contacts are copied without their account link: organizer access is granted per event.
    expect(copy.contacts).toEqual([expect.objectContaining({ name: 'Riley Event-Director' })]);
    expect((await request(owner, 'GET', `/events/${id}/frequencies`)).json().frequencies).toEqual([
      expect.objectContaining({ name: 'Course net', frequencyHz: 146_520_000 }),
    ]);
    const [station] = (await request(owner, 'GET', `/events/${id}/stations`)).json().stations;
    expect(station).toMatchObject({
      number: 4,
      isNetControl: true,
      // Same wall-clock times, 364 days later (06:00 MDT = 12:00 UTC).
      opensAt: '2028-06-12T12:00:00.000Z',
      closesAt: '2028-06-13T08:00:00.000Z',
      requiredGear: [expect.objectContaining({ categoryName: 'Battery', quantity: 2 })],
    });
    expect((await request(owner, 'GET', `/events/${id}/documents`)).json().documentation).toBe(
      '<p>Course notes</p>',
    );
    expect(
      (
        await request(coordinator, 'POST', `/events/${event.id}/copy`, {
          name: 'x',
          startDate: '2028-01-01',
        })
      ).statusCode,
    ).toBe(403);
  });
});
