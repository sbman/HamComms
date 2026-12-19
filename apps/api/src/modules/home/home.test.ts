import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  createEvent,
  createUser,
  createTestApp,
  giveEventRole,
  resetDatabase,
  signIn,
  type SignedIn,
  type TestContext,
} from '../../../test/helpers.ts';
import { events, type User } from '../../db/schema/index.ts';

describe('Home (FR-22)', () => {
  let t: TestContext;
  let ellis: User; // Event Administrator
  let parker: User; // operator
  let quinn: User; // operator
  let asEllis: SignedIn;
  let asParker: SignedIn;
  let asQuinn: SignedIn;

  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(async () => t.close());
  beforeEach(async () => {
    await resetDatabase();
    ellis = await createUser(t.db, {
      isEventAdmin: true,
      fullName: 'Ellis Eventadmin',
      createdAt: new Date(Date.now() - 60 * 86_400_000),
    });
    parker = await createUser(t.db, { fullName: 'Parker Operator', callsign: 'N2OPA' });
    quinn = await createUser(t.db, { fullName: 'Quinn Operator', callsign: 'N3OPB' });
    asEllis = await signIn(t.app, ellis.email);
    asParker = await signIn(t.app, parker.email);
    asQuinn = await signIn(t.app, quinn.email);
  });

  const call = (as: SignedIn, method: 'GET' | 'POST' | 'PUT', url: string, payload?: object) =>
    t.app.inject({ method, url: `/api/v1${url}`, headers: as.headers, payload });
  const home = async (as: SignedIn) => (await call(as, 'GET', '/home')).json();
  const team = {
    name: 'Front Range Volunteers',
    description: '',
    countryCode: 'us',
    regionName: 'Colorado',
    county: '',
    website: '',
    contactEmail: '',
    joinPolicy: 'approval',
  };
  const upcoming = (name: string, owner: string) =>
    createEvent(t.db, name, owner, {
      status: 'open',
      startDate: '2099-06-14',
      endDate: '2099-06-14',
    });

  it('FR-22.2 FR-22.6 an event invitation shows as received and sent, without the member’s email, until answered', async () => {
    const event = await upcoming('Ridgeline 100K', ellis.id);
    const made = await call(asEllis, 'POST', `/events/${event.id}/invitations`, {
      people: ['N2OPA', 'newcomer@example.org'],
    });
    expect(made.statusCode, made.body).toBe(201);

    const received = (await home(asParker)).invitationsReceived.events;
    expect(received).toEqual([
      expect.objectContaining({
        eventId: event.id,
        eventName: 'Ridgeline 100K',
        invitedBy: expect.stringContaining('Ellis Eventadmin'),
      }),
    ]);

    const sent = (await home(asEllis)).invitationsSent;
    expect(sent.total).toBe(2);
    const to = sent.items.map((i: { to: string }) => i.to).sort();
    expect(to).toEqual(['Parker Operator (N2OPA)', 'newcomer@example.org']);
    // FR-8.5: never the member's address; the new person's appears once, as an event invitation.
    expect(JSON.stringify(sent)).not.toContain(parker.email);
    expect(sent.items.every((i: { kind: string }) => i.kind === 'event')).toBe(true);
    expect(sent.items[0].link).toBe(`/events/${event.id}/invitations`);

    // Asking to work it is the answer.
    await call(asParker, 'PUT', `/events/${event.id}/my-request`, {
      availability: 'available',
      stationIds: [],
      anyStation: true,
      gearItemIds: [],
      availableFrom: null,
      availableUntil: null,
      notes: null,
    });
    expect((await home(asParker)).invitationsReceived.events).toEqual([]);
    expect((await home(asEllis)).invitationsSent.items.map((i: { to: string }) => i.to)).toEqual([
      'newcomer@example.org',
    ]);
  });

  it('FR-22.2 FR-22.6 FR-22.7 group invitations, groups with roles, and waiting requests for Group Managers', async () => {
    const id = (await call(asEllis, 'POST', '/groups', team)).json().id as string;
    await call(asEllis, 'POST', `/groups/${id}/invitations`, { people: ['N2OPA'] });
    // Quinn asks to join.
    await call(asQuinn, 'POST', `/groups/${id}/membership`);

    expect((await home(asParker)).invitationsReceived.groups).toEqual([
      {
        groupId: id,
        groupName: 'Front Range Volunteers',
        verifiedClub: false,
        invitedBy: expect.stringContaining('Ellis Eventadmin'),
      },
    ]);
    const ellisHome = await home(asEllis);
    expect(ellisHome.invitationsSent.items).toEqual([
      expect.objectContaining({
        kind: 'group',
        to: 'Parker Operator (N2OPA)',
        for: 'Front Range Volunteers',
        link: `/groups/${id}`,
      }),
    ]);
    expect(ellisHome.groups.items).toEqual([
      { id, name: 'Front Range Volunteers', kind: 'team', role: 'manager', waitingRequests: 1 },
    ]);

    // Parker accepts: the invitation is gone, the group is his, without manager's details.
    await call(asParker, 'POST', `/groups/${id}/membership`);
    const parkerHome = await home(asParker);
    expect(parkerHome.invitationsReceived.groups).toEqual([]);
    expect(parkerHome.groups.items).toEqual([
      { id, name: 'Front Range Volunteers', kind: 'team', role: 'member', waitingRequests: null },
    ]);
    expect((await home(asEllis)).invitationsSent.total).toBe(0);
  });

  it('FR-22.6 lists invitations to join HamComms that are still open, by the address typed', async () => {
    const member = await createUser(t.db, { createdAt: new Date(Date.now() - 60 * 86_400_000) });
    const asMember = await signIn(t.app, member.email);
    await call(asMember, 'POST', '/invitations', {
      emails: ['friend@example.org'],
      role: 'operator',
    });
    expect((await home(asMember)).invitationsSent.items).toEqual([
      expect.objectContaining({
        kind: 'join',
        to: 'friend@example.org',
        for: 'HamComms',
        link: '/admin/invitations',
        expiresAt: expect.any(String),
      }),
    ]);
    // Nobody else sees them.
    expect((await home(asQuinn)).invitationsSent.total).toBe(0);
  });

  it('FR-22.4 events managed: upcoming only, soonest first, with operators still needed', async () => {
    for (let i = 1; i <= 6; i += 1) await upcoming(`Event ${i}`, ellis.id);
    const past = await createEvent(t.db, 'Last Year', ellis.id, {
      status: 'completed',
      startDate: '2020-06-14',
      endDate: '2020-06-14',
    });
    const managed = (await home(asEllis)).eventsManaged;
    expect(managed.total).toBe(6);
    expect(managed.items).toHaveLength(6);
    expect(managed.items[0]).toMatchObject({ status: 'open', openPositions: 0, roles: ['owner'] });
    expect(managed.items.map((e: { id: string }) => e.id)).not.toContain(past.id);

    // A Coordinator sees the event they coordinate; an operator sees none.
    const [first] = await t.db.select().from(events).where(eq(events.name, 'Event 1'));
    await giveEventRole(t.db, quinn.id, first!.id, 'coordinator');
    expect((await home(asQuinn)).eventsManaged.items).toEqual([
      expect.objectContaining({ name: 'Event 1', roles: ['coordinator'] }),
    ]);
    expect((await home(asParker)).eventsManaged).toEqual({ items: [], total: 0 });
  });

  it('FR-22.1 needs a signed-in member', async () => {
    expect((await t.app.inject({ method: 'GET', url: '/api/v1/home' })).statusCode).toBe(401);
  });
});
