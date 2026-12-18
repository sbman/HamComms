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
import { assignments, events, type Event, type User } from '../../db/schema/index.ts';

describe('participation history (FR-14)', () => {
  let t: TestContext;
  let event: Event;
  let parker: User;
  let asParker: SignedIn;
  let asCoordinator: SignedIn;
  let assignmentId: string;

  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(async () => t.close());
  beforeEach(async () => {
    await resetDatabase();
    event = await createEvent(t.db, 'Desert Sky 50K');
    await t.db
      .update(events)
      .set({ startDate: '2026-10-17', endDate: '2026-10-17' })
      .where(eq(events.id, event.id));
    const station = await createStation(t.db, event.id, {
      number: 2,
      name: 'Ridge Top',
      opensAt: new Date('2026-10-17T12:00:00Z'),
      closesAt: new Date('2026-10-17T20:00:00Z'),
    });
    parker = await createUser(t.db);
    const [a] = await t.db
      .insert(assignments)
      .values({
        eventId: event.id,
        stationId: station.id,
        userId: parker.id,
        startsAt: station.opensAt,
        endsAt: station.closesAt,
      })
      .returning();
    assignmentId = a!.id;
    asParker = await signIn(t.app, parker.email);
    const c = await createUser(t.db);
    await giveEventRole(t.db, c.id, event.id, 'coordinator');
    asCoordinator = await signIn(t.app, c.email);
  });

  const call = (
    as: SignedIn,
    method: 'GET' | 'POST' | 'PUT' | 'DELETE',
    url: string,
    payload?: object,
  ) => t.app.inject({ method, url: `/api/v1${url}`, headers: as.headers, payload });
  const mine = async () => (await call(asParker, 'GET', '/history/mine')).json().entries;

  it('FR-14.1 FR-14.2 history comes from assignments once the event is completed', async () => {
    expect(await mine()).toEqual([]);
    await t.db.update(events).set({ status: 'completed' }).where(eq(events.id, event.id));
    expect(await mine()).toEqual([
      expect.objectContaining({
        source: 'assignment',
        eventName: 'Desert Sky 50K',
        eventDate: '2026-10-17',
        stationName: '02 Ridge Top',
        attendance: null,
      }),
    ]);
    // Archived events stay in history.
    await t.db.update(events).set({ archivedAt: new Date() }).where(eq(events.id, event.id));
    expect(await mine()).toHaveLength(1);
  });

  it('FR-14.4 event managers mark worked or no-show; no-shows leave history', async () => {
    await t.db.update(events).set({ status: 'completed' }).where(eq(events.id, event.id));
    const mark = (attendance: string | null, as = asCoordinator) =>
      call(as, 'PUT', `/events/${event.id}/assignments/${assignmentId}/attendance`, { attendance });
    expect((await mark('worked', asParker)).statusCode).toBe(403);
    expect((await mark('worked')).statusCode).toBe(200);
    expect((await mine())[0].attendance).toBe('worked');
    await mark('no_show');
    expect(await mine()).toEqual([]);
  });

  it('FR-14.4 marks everyone who has started as worked in one go', async () => {
    const res = await call(asCoordinator, 'POST', `/events/${event.id}/attendance/all-worked`);
    expect(res.json()).toEqual({ marked: 1 });
  });

  it('FR-14.4 attendance can’t be marked before the shift starts', async () => {
    await t.db.update(assignments).set({
      startsAt: new Date(Date.now() + 86_400_000),
      endsAt: new Date(Date.now() + 2 * 86_400_000),
    });
    const res = await call(
      asCoordinator,
      'PUT',
      `/events/${event.id}/assignments/${assignmentId}/attendance`,
      {
        attendance: 'worked',
      },
    );
    expect(res.json().error.code).toBe('NOT_STARTED');
  });

  it('FR-14.3 FR-14.4 Administrators see anyone’s history and add past events', async () => {
    const admin = await signIn(t.app, (await createUser(t.db, { isAdmin: true })).email);
    const added = await call(admin, 'POST', `/operators/${parker.id}/history`, {
      eventName: 'Old Mill Marathon',
      eventDate: '2019-05-04',
      stationName: 'Aid 3',
      notes: 'From the 2019 paper roster.',
    });
    expect(added.statusCode).toBe(201);
    expect((await call(admin, 'GET', `/operators/${parker.id}/history`)).json().entries).toEqual([
      expect.objectContaining({
        source: 'manual',
        eventName: 'Old Mill Marathon',
        stationName: 'Aid 3',
      }),
    ]);
    expect(await mine()).toHaveLength(1);
    // FR-14.3: their own, yes; someone else's, no.
    expect((await call(asParker, 'GET', `/operators/${parker.id}/history`)).statusCode).toBe(200);
    const stranger = await signIn(t.app, (await createUser(t.db)).email);
    expect((await call(stranger, 'GET', `/operators/${parker.id}/history`)).statusCode).toBe(403);
    expect(
      (await call(admin, 'DELETE', `/operators/${parker.id}/history/${added.json().id}`))
        .statusCode,
    ).toBe(200);
    expect(await mine()).toEqual([]);
  });

  it('the team shows attendance to event managers', async () => {
    await call(asCoordinator, 'PUT', `/events/${event.id}/assignments/${assignmentId}/attendance`, {
      attendance: 'worked',
    });
    const team = (await call(asCoordinator, 'GET', `/events/${event.id}/team`)).json();
    expect(team.stations[0].members[0]).toMatchObject({ assignmentId, attendance: 'worked' });
  });
});
