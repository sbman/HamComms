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
import { assignments, raceContacts, races, type Race, type User } from '../../db/schema/index.ts';
import { toCsv } from './csv.ts';

describe('race schedule (FR-12)', () => {
  let t: TestContext;
  let race: Race;
  let coordinator: User;
  let sharer: User; // shares contact details
  let private_: User; // doesn't
  let asCoordinator: SignedIn;

  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(async () => t.close());
  beforeEach(async () => {
    await resetDatabase();
    race = await createRace(t.db, 'Ridgeline 100K');
    await t.db
      .update(races)
      .set({ trackingSystem: 'Paper logs', venue: 'Ridgeline Trailhead' })
      .where(eq(races.id, race.id));
    const station = await createStation(t.db, race.id, {
      number: 2,
      name: 'Ridge Top',
      location: 'Mile 18',
    });
    coordinator = await createUser(t.db, {
      fullName: 'Casey Coordinator',
      mobilePhone: '555-0100',
    });
    await giveRaceRole(t.db, coordinator.id, race.id, 'coordinator');
    sharer = await createUser(t.db, {
      fullName: 'Quinn Operator',
      mobilePhone: '555-0102',
      contactSharing: true,
    });
    private_ = await createUser(t.db, {
      fullName: 'Parker Operator',
      mobilePhone: '555-0101',
      contactSharing: false,
    });
    for (const [user, from, until] of [
      [sharer, '12:00', '16:00'],
      [private_, '16:00', '20:00'],
    ] as const)
      await t.db.insert(assignments).values({
        raceId: race.id,
        stationId: station.id,
        userId: user.id,
        startsAt: new Date(`2027-06-14T${from}:00Z`),
        endsAt: new Date(`2027-06-14T${until}:00Z`),
      });
    await t.db.insert(raceContacts).values({
      raceId: race.id,
      name: 'Riley Race-Director',
      phone: '555-0150',
      email: null,
      notes: null,
    });
    asCoordinator = await signIn(t.app, coordinator.email);
  });

  const schedule = (as: SignedIn) =>
    t.app.inject({ method: 'GET', url: `/api/v1/races/${race.id}/schedule`, headers: as.headers });
  const operatorsOf = (body: { stations: { operators: unknown[] }[] }) =>
    body.stations[0]!.operators;

  it('FR-12.1 FR-12.3 lists stations, operators with their hours, contacts and tracking system', async () => {
    const body = (await schedule(asCoordinator)).json();
    expect(body.race).toMatchObject({ name: 'Ridgeline 100K', trackingSystem: 'Paper logs' });
    expect(body.contacts).toEqual([
      expect.objectContaining({ name: 'Riley Race-Director', phone: '555-0150' }),
    ]);
    expect(body.coordinators).toEqual([expect.objectContaining({ fullName: 'Casey Coordinator' })]);
    expect(body.stations[0]).toMatchObject({ number: 2, name: 'Ridge Top', location: 'Mile 18' });
    expect(operatorsOf(body)).toEqual([
      expect.objectContaining({ fullName: 'Quinn Operator', startsAt: '2027-06-14T12:00:00.000Z' }),
      expect.objectContaining({
        fullName: 'Parker Operator',
        startsAt: '2027-06-14T16:00:00.000Z',
      }),
    ]);
  });

  it('FR-12.2 race managers see every assigned operator’s phone and email', async () => {
    const ops = operatorsOf((await schedule(asCoordinator)).json());
    expect(ops).toEqual([
      expect.objectContaining({ phone: '555-0102', email: sharer.email }),
      expect.objectContaining({ phone: '555-0101', email: private_.email }),
    ]);
  });

  it('FR-12.2 assigned operators see contacts only for those who share them', async () => {
    const asSharer = await signIn(t.app, sharer.email);
    const body = (await schedule(asSharer)).json();
    expect(operatorsOf(body)).toEqual([
      expect.objectContaining({ fullName: 'Quinn Operator', phone: '555-0102' }),
      expect.objectContaining({ fullName: 'Parker Operator', phone: null, email: null }),
    ]);
    // Gear coverage is a race manager's view.
    expect(body.stations[0].gear).toBeNull();
  });

  it('FR-12.2 FR-1.11 Race Organizers see shared contacts, and always the Coordinators’', async () => {
    const org = await createUser(t.db, { kind: 'organizer' });
    await giveRaceRole(t.db, org.id, race.id, 'organizer');
    const body = (await schedule(await signIn(t.app, org.email))).json();
    expect(operatorsOf(body)).toEqual([
      expect.objectContaining({ phone: '555-0102' }),
      expect.objectContaining({ phone: null }),
    ]);
    expect(body.coordinators[0]).toMatchObject({ mobilePhone: '555-0100' });
  });

  it('FR-12.5 operators who aren’t assigned can’t see the schedule', async () => {
    const outsider = await signIn(t.app, (await createUser(t.db)).email);
    expect((await schedule(outsider)).statusCode).toBe(403);
    const csv = await t.app.inject({
      method: 'GET',
      url: `/api/v1/races/${race.id}/schedule.csv`,
      headers: outsider.headers,
    });
    expect(csv.statusCode).toBe(403);
  });

  it('FR-12.6 TR-8.3 exports CSV with a BOM, one row per shift, in race time, respecting visibility', async () => {
    const asSharer = await signIn(t.app, sharer.email);
    const res = await t.app.inject({
      method: 'GET',
      url: `/api/v1/races/${race.id}/schedule.csv`,
      headers: asSharer.headers,
    });
    expect(res.headers['content-type']).toContain('text/csv');
    expect(res.headers['content-disposition']).toContain('ridgeline-100k-schedule.csv');
    expect(res.body.startsWith('\uFEFF')).toBe(true);
    const lines = res.body.slice(1).trim().split('\r\n');
    expect(lines).toHaveLength(3);
    // Denver is UTC−6: 12:00 UTC is 06:00 race time.
    expect(lines[1]).toContain('"Quinn Operator"');
    expect(lines[1]).toContain('"2027-06-14 06:00"');
    expect(lines[1]).toContain('"555-0102"');
    expect(lines[2]).toContain('"Parker Operator"');
    expect(lines[2]).not.toContain('555-0101');
  });

  it('TR-8.3 neutralises values a spreadsheet would run as formulas', () => {
    expect(toCsv([['=HYPERLINK("x")', '+1 555', '-2', '@SUM', 'Plain "quote"']])).toBe(
      '\uFEFF"\'=HYPERLINK(""x"")","\'+1 555","\'-2","\'@SUM","Plain ""quote"""\r\n',
    );
  });
});
