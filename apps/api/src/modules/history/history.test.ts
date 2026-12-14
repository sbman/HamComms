import { eq } from 'drizzle-orm';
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
import { assignments, races, type Race, type User } from '../../db/schema/index.ts';

describe('participation history (FR-14)', () => {
  let t: TestContext;
  let race: Race;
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
    race = await createRace(t.db, 'Desert Sky 50K');
    await t.db
      .update(races)
      .set({ startDate: '2026-10-17', endDate: '2026-10-17' })
      .where(eq(races.id, race.id));
    const station = await createStation(t.db, race.id, {
      number: 2,
      name: 'Ridge Top',
      opensAt: new Date('2026-10-17T12:00:00Z'),
      closesAt: new Date('2026-10-17T20:00:00Z'),
    });
    parker = await createUser(t.db);
    const [a] = await t.db
      .insert(assignments)
      .values({
        raceId: race.id,
        stationId: station.id,
        userId: parker.id,
        startsAt: station.opensAt,
        endsAt: station.closesAt,
      })
      .returning();
    assignmentId = a!.id;
    asParker = await signIn(t.app, parker.email);
    const c = await createUser(t.db);
    await giveRaceRole(t.db, c.id, race.id, 'coordinator');
    asCoordinator = await signIn(t.app, c.email);
  });

  const call = (
    as: SignedIn,
    method: 'GET' | 'POST' | 'PUT' | 'DELETE',
    url: string,
    payload?: object,
  ) => t.app.inject({ method, url: `/api/v1${url}`, headers: as.headers, payload });
  const mine = async () => (await call(asParker, 'GET', '/history/mine')).json().entries;

  it('FR-14.1 FR-14.2 history comes from assignments once the race is completed', async () => {
    expect(await mine()).toEqual([]);
    await t.db.update(races).set({ status: 'completed' }).where(eq(races.id, race.id));
    expect(await mine()).toEqual([
      expect.objectContaining({
        source: 'assignment',
        raceName: 'Desert Sky 50K',
        raceDate: '2026-10-17',
        stationName: '02 Ridge Top',
        attendance: null,
      }),
    ]);
    // Archived races stay in history.
    await t.db.update(races).set({ archivedAt: new Date() }).where(eq(races.id, race.id));
    expect(await mine()).toHaveLength(1);
  });

  it('FR-14.4 race managers mark worked or no-show; no-shows leave history', async () => {
    await t.db.update(races).set({ status: 'completed' }).where(eq(races.id, race.id));
    const mark = (attendance: string | null, as = asCoordinator) =>
      call(as, 'PUT', `/races/${race.id}/assignments/${assignmentId}/attendance`, { attendance });
    expect((await mark('worked', asParker)).statusCode).toBe(403);
    expect((await mark('worked')).statusCode).toBe(200);
    expect((await mine())[0].attendance).toBe('worked');
    await mark('no_show');
    expect(await mine()).toEqual([]);
  });

  it('FR-14.4 marks everyone who has started as worked in one go', async () => {
    const res = await call(asCoordinator, 'POST', `/races/${race.id}/attendance/all-worked`);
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
      `/races/${race.id}/assignments/${assignmentId}/attendance`,
      {
        attendance: 'worked',
      },
    );
    expect(res.json().error.code).toBe('NOT_STARTED');
  });

  it('FR-14.3 FR-14.4 Administrators see anyone’s history and add past races', async () => {
    const admin = await signIn(t.app, (await createUser(t.db, { isAdmin: true })).email);
    const added = await call(admin, 'POST', `/operators/${parker.id}/history`, {
      raceName: 'Old Mill Marathon',
      raceDate: '2019-05-04',
      stationName: 'Aid 3',
      notes: 'From the 2019 paper roster.',
    });
    expect(added.statusCode).toBe(201);
    expect((await call(admin, 'GET', `/operators/${parker.id}/history`)).json().entries).toEqual([
      expect.objectContaining({
        source: 'manual',
        raceName: 'Old Mill Marathon',
        stationName: 'Aid 3',
      }),
    ]);
    expect(await mine()).toHaveLength(1);
    expect((await call(asParker, 'GET', `/operators/${parker.id}/history`)).statusCode).toBe(403);
    expect(
      (await call(admin, 'DELETE', `/operators/${parker.id}/history/${added.json().id}`))
        .statusCode,
    ).toBe(200);
    expect(await mine()).toEqual([]);
  });

  it('the team shows attendance to race managers', async () => {
    await call(asCoordinator, 'PUT', `/races/${race.id}/assignments/${assignmentId}/attendance`, {
      attendance: 'worked',
    });
    const team = (await call(asCoordinator, 'GET', `/races/${race.id}/team`)).json();
    expect(team.stations[0].members[0]).toMatchObject({ assignmentId, attendance: 'worked' });
  });
});
