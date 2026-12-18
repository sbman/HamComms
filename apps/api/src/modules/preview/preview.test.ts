import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  createEvent,
  createTestApp,
  createUser,
  giveEventRole,
  resetDatabase,
  signIn,
  type SignedIn,
  type TestContext,
} from '../../../test/helpers.ts';
import { SAMPLE_EMAIL_DOMAIN, SAMPLE_EVENT } from '../../db/sample-data.ts';
import { events, users, type Event, type User } from '../../db/schema/index.ts';

describe('Administrator role preview (FR-1.13)', () => {
  let t: TestContext;
  let ridgeline: Event;
  let canyon: Event;
  let admin: User;
  let asAdmin: SignedIn;

  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(async () => t.close());
  beforeEach(async () => {
    await resetDatabase();
    ridgeline = await createEvent(t.db, 'Live Ridgeline');
    canyon = await createEvent(t.db, 'Live Canyon');
    admin = await createUser(t.db, { isAdmin: true, fullName: 'Avery Admin' });
    asAdmin = await signIn(t.app, admin.email);
  });

  const call = (
    who: SignedIn,
    method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
    url: string,
    payload?: object,
  ) => t.app.inject({ method, url, headers: who.headers, ...(payload ? { payload } : {}) });
  const start = (who: SignedIn, body: object) => call(who, 'POST', '/api/v1/preview', body);
  const session = async (who: SignedIn) =>
    (await call(who, 'GET', '/api/v1/auth/session')).json().user;
  const eventNames = async (who: SignedIn) =>
    ((await call(who, 'GET', '/api/v1/events')).json().events as { name: string }[]).map(
      (r) => r.name,
    );

  it('FR-1.13 only Administrators can preview a role', async () => {
    const operator = await createUser(t.db);
    const asOperator = await signIn(t.app, operator.email);
    const coordinator = await createUser(t.db);
    await giveEventRole(t.db, coordinator.id, ridgeline.id, 'coordinator');
    const asCoordinator = await signIn(t.app, coordinator.email);

    for (const who of [asOperator, asCoordinator]) {
      expect((await start(who, { role: 'operator', data: 'live' })).statusCode).toBe(403);
      expect((await start(who, { role: 'operator', data: 'sample' })).statusCode).toBe(403);
      expect((await call(who, 'GET', '/api/v1/preview/options')).statusCode).toBe(403);
      expect((await session(who)).preview).toBeUndefined();
    }
    const signedOut = await t.app.inject({
      method: 'POST',
      url: '/api/v1/preview',
      payload: { role: 'operator', data: 'live' },
    });
    expect(signedOut.statusCode).toBe(401);
  });

  it('FR-1.13 a live Operator preview drops Administrator rights until it ends', async () => {
    const res = await start(asAdmin, { role: 'operator', data: 'live' });
    expect(res.statusCode).toBe(200);
    expect(res.json().user).toMatchObject({
      id: admin.id,
      isAdmin: false,
      preview: { role: 'operator', data: 'live', administrator: { fullName: 'Avery Admin' } },
    });
    expect(await session(asAdmin)).toMatchObject({ isAdmin: false, preview: { role: 'operator' } });
    expect((await call(asAdmin, 'GET', '/api/v1/users')).statusCode).toBe(403);
    expect(await eventNames(asAdmin)).toEqual(expect.arrayContaining(['Live Ridgeline']));

    const ended = await call(asAdmin, 'DELETE', '/api/v1/preview');
    expect(ended.statusCode).toBe(200);
    expect(ended.json().user.isAdmin).toBe(true);
    expect(ended.json().user.preview).toBeUndefined();
    expect((await call(asAdmin, 'GET', '/api/v1/users')).statusCode).toBe(200);
  });

  it('FR-1.13 a preview is read-only', async () => {
    await start(asAdmin, { role: 'coordinator', data: 'live', eventId: ridgeline.id });
    const attempts = [
      call(asAdmin, 'PUT', `/api/v1/events/${ridgeline.id}`, {
        name: 'Renamed',
        startDate: '2027-06-14',
        endDate: '2027-06-14',
        timeZone: 'America/Denver',
      }),
      call(asAdmin, 'POST', `/api/v1/events/${ridgeline.id}/stations`, {}),
      call(asAdmin, 'PATCH', '/api/v1/profile', { themePreference: 'dark' }),
      call(asAdmin, 'DELETE', `/api/v1/events/${ridgeline.id}`),
    ];
    for (const res of await Promise.all(attempts)) {
      expect(res.statusCode).toBe(403);
      expect(res.json().error.code).toBe('PREVIEW_READ_ONLY');
    }
    const [event] = await t.db.select().from(events).where(eq(events.id, ridgeline.id));
    expect(event?.name).toBe('Live Ridgeline');
    // Switching the preview, ending it and signing out still work.
    expect((await start(asAdmin, { role: 'operator', data: 'live' })).statusCode).toBe(200);
    expect((await call(asAdmin, 'POST', '/api/v1/auth/logout')).statusCode).toBe(200);
  });

  it('FR-1.13 live Coordinator and Organizer previews are limited to the chosen event', async () => {
    await start(asAdmin, { role: 'coordinator', data: 'live', eventId: ridgeline.id });
    const detail = async (event: Event) =>
      (await call(asAdmin, 'GET', `/api/v1/events/${event.id}`)).json().event;
    expect((await detail(ridgeline)).permissions).toMatchObject({
      manage: true,
      administer: false,
    });
    expect((await detail(canyon)).permissions.manage).toBe(false);
    expect(await session(asAdmin)).toMatchObject({
      coordinatorEventIds: [ridgeline.id],
      preview: { role: 'coordinator', eventName: 'Live Ridgeline' },
    });

    await start(asAdmin, { role: 'organizer', data: 'live', eventId: ridgeline.id });
    expect(await session(asAdmin)).toMatchObject({
      kind: 'organizer',
      organizerEventIds: [ridgeline.id],
    });
    expect(await eventNames(asAdmin)).toEqual(['Live Ridgeline']);
    expect((await call(asAdmin, 'GET', `/api/v1/events/${canyon.id}`)).statusCode).toBe(404);
  });

  it('FR-1.13 validates the choice of role, data and event', async () => {
    const noEvent = await start(asAdmin, { role: 'coordinator', data: 'live' });
    expect(noEvent.statusCode).toBe(400);
    expect(noEvent.json().error.fields.eventId).toBe('Choose an event.');
    expect((await start(asAdmin, { role: 'admin', data: 'live' })).statusCode).toBe(400);
    const missing = await start(asAdmin, {
      role: 'organizer',
      data: 'live',
      eventId: '019b0000-0000-7000-8000-000000000000',
    });
    expect(missing.statusCode).toBe(404);
  });

  it('FR-1.13 sample data replaces live data for the whole preview', async () => {
    const options = (await call(asAdmin, 'GET', '/api/v1/preview/options')).json();
    expect(options.sampleAvailable).toBe(true);
    expect(options.events.map((r: { name: string }) => r.name).sort()).toEqual([
      'Live Canyon',
      'Live Ridgeline',
    ]);

    const res = await start(asAdmin, { role: 'operator', data: 'sample' });
    expect(res.statusCode).toBe(200);
    const user = res.json().user;
    expect(user.email).toBe(`operator2@${SAMPLE_EMAIL_DOMAIN}`);
    expect(user.preview).toMatchObject({ role: 'operator', data: 'sample' });
    const names = await eventNames(asAdmin);
    expect(names).toContain(SAMPLE_EVENT);
    expect(names).not.toContain('Live Ridgeline');
    const mine = await call(asAdmin, 'GET', '/api/v1/assignments/mine');
    expect(mine.statusCode).toBe(200);
    // The options still list live events while previewing sample data.
    const during = (await call(asAdmin, 'GET', '/api/v1/preview/options')).json();
    expect(during.events).toHaveLength(2);

    await start(asAdmin, { role: 'admin', data: 'sample' });
    const people = (await call(asAdmin, 'GET', '/api/v1/users')).json();
    const emails = (people.users as { email: string }[]).map((u) => u.email);
    expect(emails.length).toBeGreaterThan(5);
    expect(emails.every((e) => e.endsWith(`@${SAMPLE_EMAIL_DOMAIN}`))).toBe(true);
    expect((await call(asAdmin, 'POST', '/api/v1/events', {})).json().error.code).toBe(
      'PREVIEW_READ_ONLY',
    );

    await call(asAdmin, 'DELETE', '/api/v1/preview');
    expect(await eventNames(asAdmin)).not.toContain(SAMPLE_EVENT);
    // Nothing from the sample data reached the live tables.
    const live = await t.db.select({ email: users.email }).from(users);
    expect(live.some((u) => u.email.endsWith(`@${SAMPLE_EMAIL_DOMAIN}`))).toBe(false);
  });

  it('FR-1.13 a sample Coordinator preview manages the sample event', async () => {
    await start(asAdmin, { role: 'coordinator', data: 'sample' });
    const me = await session(asAdmin);
    expect(me.preview).toMatchObject({ role: 'coordinator', eventName: SAMPLE_EVENT });
    const detail = (await call(asAdmin, 'GET', `/api/v1/events/${me.preview.eventId}`)).json()
      .event;
    expect(detail.name).toBe(SAMPLE_EVENT);
    expect(detail.permissions.manage).toBe(true);
    const requests = await call(asAdmin, 'GET', `/api/v1/events/${me.preview.eventId}/staffing`);
    expect(requests.statusCode).toBe(200);
  });

  it('FR-1.13 an Event Administrator preview runs the sample events that person owns', async () => {
    await start(asAdmin, { role: 'eventadmin', data: 'sample' });
    const me = await session(asAdmin);
    expect(me).toMatchObject({
      isAdmin: false,
      isEventAdmin: true,
      preview: { role: 'eventadmin' },
    });
    expect(me.ownedEventIds.length).toBeGreaterThan(0);
    const owned = (await call(asAdmin, 'GET', '/api/v1/events'))
      .json()
      .events.filter((e: { myRoles: string[] }) => e.myRoles.includes('owner'));
    expect(owned.map((e: { name: string }) => e.name)).toContain(SAMPLE_EVENT);
    expect((await call(asAdmin, 'GET', '/api/v1/users')).statusCode).toBe(403);
  });

  it('FR-1.13 sample data shows groups, a verified club, several event types and accepted terms', async () => {
    await start(asAdmin, { role: 'eventadmin', data: 'sample' });
    const me = await session(asAdmin);
    expect(me.termsNeeded).toBeUndefined();
    const groups = (await call(asAdmin, 'GET', '/api/v1/groups')).json().groups as {
      name: string;
      kind: string;
    }[];
    expect(groups.map((g) => g.kind)).toEqual(expect.arrayContaining(['club', 'team']));
    const types = new Set(
      (
        (await call(asAdmin, 'GET', '/api/v1/events')).json().events as { eventTypeName: string }[]
      ).map((e) => e.eventTypeName),
    );
    expect(types.size).toBeGreaterThanOrEqual(3);

    await start(asAdmin, { role: 'operator', data: 'sample' });
    expect((await session(asAdmin)).termsNeeded).toBeUndefined();
  });

  it('FR-1.13 a live Event Administrator preview has no events unless the Administrator owns some', async () => {
    const res = await start(asAdmin, { role: 'eventadmin', data: 'live' });
    expect(res.statusCode).toBe(200);
    expect(res.json().user).toMatchObject({ isEventAdmin: true, ownedEventIds: [] });
  });

  it('FR-1.13 a preview ends when its Administrator loses the role', async () => {
    await start(asAdmin, { role: 'operator', data: 'sample' });
    await t.db.update(users).set({ isAdmin: false }).where(eq(users.id, admin.id));
    const me = await session(asAdmin);
    expect(me.id).toBe(admin.id);
    expect(me.preview).toBeUndefined();
    expect((await start(asAdmin, { role: 'operator', data: 'live' })).statusCode).toBe(403);
  });

  it('FR-1.13 a live preview ends when its event is archived', async () => {
    await start(asAdmin, { role: 'coordinator', data: 'live', eventId: canyon.id });
    await t.db.update(events).set({ archivedAt: new Date() }).where(eq(events.id, canyon.id));
    const me = await session(asAdmin);
    expect(me.preview).toBeUndefined();
    expect(me.isAdmin).toBe(true);
  });

  it('FR-1.13 works in a production build', async () => {
    const prod = await createTestApp({ config: { NODE_ENV: 'production' } });
    try {
      const asProdAdmin = await signIn(prod.app, admin.email);
      const res = await prod.app.inject({
        method: 'POST',
        url: '/api/v1/preview',
        headers: asProdAdmin.headers,
        payload: { role: 'operator', data: 'sample' },
      });
      expect(res.statusCode).toBe(200);
      expect(res.json().user.preview.data).toBe('sample');
    } finally {
      await prod.close();
    }
  });
});
