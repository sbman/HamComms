import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  createRace,
  createStation,
  createTestApp,
  createUser,
  dbErrorMessage,
  giveRaceRole,
  resetDatabase,
  signIn,
  type SignedIn,
  type TestContext,
} from '../../../test/helpers.ts';
import {
  assignments,
  auditLog,
  raceRequests,
  races,
  reports,
  stations,
  type Race,
  type User,
} from '../../db/schema/index.ts';

describe('archiving and the audit log (FR-15, FR-16)', () => {
  let t: TestContext;
  let race: Race;
  let admin: User;
  let asAdmin: SignedIn;
  let parker: User;
  let asParker: SignedIn;
  let asCoordinator: SignedIn;

  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(async () => t.close());
  beforeEach(async () => {
    await resetDatabase();
    race = await createRace(t.db, 'Desert Sky 50K');
    await t.db
      .update(races)
      .set({ status: 'completed', startDate: '2026-10-17', endDate: '2026-10-17' })
      .where(eq(races.id, race.id));
    const station = await createStation(t.db, race.id, { number: 2, name: 'Mesa Top' });
    admin = await createUser(t.db, { isAdmin: true, fullName: 'Avery Admin' });
    asAdmin = await signIn(t.app, admin.email);
    parker = await createUser(t.db, { fullName: 'Parker Operator' });
    asParker = await signIn(t.app, parker.email);
    const c = await createUser(t.db);
    await giveRaceRole(t.db, c.id, race.id, 'coordinator');
    asCoordinator = await signIn(t.app, c.email);
    await t.db.insert(assignments).values({
      raceId: race.id,
      stationId: station.id,
      userId: parker.id,
      startsAt: station.opensAt,
      endsAt: station.closesAt,
      attendance: 'worked',
    });
    await t.db.insert(raceRequests).values({
      raceId: race.id,
      userId: parker.id,
      availability: 'available',
      status: 'assigned',
    });
    await t.db.insert(reports).values({
      raceId: race.id,
      stationId: station.id,
      stationLabel: '02 Mesa Top',
      authorId: parker.id,
      wentWell: 'Clear signal.',
    });
  });

  const call = (
    as: SignedIn,
    method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
    url: string,
    payload?: object,
  ) => t.app.inject({ method, url: `/api/v1${url}`, headers: as.headers, payload });
  const archive = (type: string, ids: string[], archived = true, as = asAdmin) =>
    call(as, 'POST', '/admin/archive', { type, ids, archived });
  const snapshot = async () => ({
    race: (await t.db.select().from(races).where(eq(races.id, race.id)))[0]!,
    stations: await t.db.select().from(stations).where(eq(stations.raceId, race.id)),
    assignments: await t.db.select().from(assignments).where(eq(assignments.raceId, race.id)),
    requests: await t.db.select().from(raceRequests).where(eq(raceRequests.raceId, race.id)),
    reports: await t.db.select().from(reports).where(eq(reports.raceId, race.id)),
  });

  it('FR-15.3 archiving and unarchiving a race restores everything exactly', async () => {
    const before = await snapshot();
    expect((await archive('races', [race.id])).json()).toEqual({ changed: 1 });
    expect((await archive('races', [race.id], false)).json()).toEqual({ changed: 1 });
    const after = await snapshot();
    expect({ ...after, race: { ...after.race, updatedAt: null } }).toEqual({
      ...before,
      race: { ...before.race, updatedAt: null },
    });
  });

  it('FR-15.4 archived races leave everyday views but stay in history; Administrators still see them', async () => {
    await archive('races', [race.id]);
    expect((await call(asParker, 'GET', '/races')).json().races).toEqual([]);
    expect((await call(asParker, 'GET', `/races/${race.id}`)).statusCode).toBe(404);
    expect((await call(asParker, 'GET', '/reports')).json().total).toBe(0);
    expect((await call(asParker, 'GET', '/assignments/mine')).json().assignments).toEqual([]);
    expect((await call(asParker, 'GET', '/requests/mine')).json().requests).toEqual([]);
    expect((await call(asParker, 'GET', '/history/mine')).json().entries).toHaveLength(1);
    const detail = (await call(asAdmin, 'GET', `/races/${race.id}`)).json().race;
    expect(detail).toMatchObject({ archived: true, permissions: { manage: false } });
    const list = (await call(asAdmin, 'GET', '/admin/archive?type=races&q=desert')).json();
    expect(list.records).toEqual([
      expect.objectContaining({ title: 'Desert Sky 50K', date: '2026-10-17' }),
    ]);
    expect((await call(asAdmin, 'GET', '/admin/archive?type=races&q=canyon')).json().total).toBe(0);
  });

  it('FR-15.6 archived races are read-only', async () => {
    await archive('races', [race.id]);
    const res = await call(asAdmin, 'PUT', `/races/${race.id}`, {
      name: 'Renamed',
      startDate: '2026-10-17',
      endDate: '2026-10-17',
      timeZone: 'America/Denver',
      venue: null,
      trackingSystem: null,
      status: 'completed',
    });
    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe('RACE_ARCHIVED');
    expect(
      (await call(asAdmin, 'POST', `/races/${race.id}/attendance/all-worked`)).statusCode,
    ).toBe(409);
  });

  it('FR-15.5 an archived account can’t sign in, leaves lists, and keeps its history and reports', async () => {
    expect((await archive('users', [parker.id])).json()).toEqual({ changed: 1 });
    expect((await call(asParker, 'GET', '/auth/session')).json().user).toBeNull();
    const login = await t.app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email: parker.email, password: 'correct-horse-battery' },
    });
    expect(login.statusCode).toBe(403);
    const operators = (await call(asAdmin, 'GET', '/operators')).json();
    expect(JSON.stringify(operators)).not.toContain('Parker Operator');
    expect(
      (await call(asAdmin, 'GET', `/operators/${parker.id}/history`)).json().entries,
    ).toHaveLength(1);
    expect((await call(asCoordinator, 'GET', '/reports')).json().total).toBe(1);
    expect((await call(asAdmin, 'GET', '/admin/archive?type=users&q=park')).json().records).toEqual(
      [expect.objectContaining({ title: expect.stringContaining('Parker Operator') })],
    );
  });

  it('never archives the last Administrator, or yourself', async () => {
    expect((await archive('users', [admin.id])).statusCode).toBe(409);
  });

  it('FR-15.1 archives a single report', async () => {
    const [report] = await t.db.select().from(reports);
    await archive('reports', [report!.id]);
    expect((await call(asParker, 'GET', '/reports')).json().total).toBe(0);
    expect((await call(asAdmin, 'GET', '/admin/archive?type=reports&q=signal')).json().total).toBe(
      1,
    );
  });

  it('FR-15.7 lists completed races ended before a date for archiving several at once', async () => {
    const other = await createRace(t.db, 'Canyon Rim 50');
    await t.db
      .update(races)
      .set({ status: 'completed', startDate: '2025-09-01', endDate: '2025-09-01' })
      .where(eq(races.id, other.id));
    const list = (
      await call(asAdmin, 'GET', '/admin/archive/races-to-archive?completedBefore=2026-01-01')
    ).json();
    expect(list.races.map((r: { name: string }) => r.name)).toEqual(['Canyon Rim 50']);
    expect((await archive('races', [race.id, other.id])).json()).toEqual({ changed: 2 });
  });

  it('only Administrators archive', async () => {
    expect((await archive('races', [race.id], true, asCoordinator)).statusCode).toBe(403);
    expect((await call(asCoordinator, 'GET', '/admin/audit')).statusCode).toBe(403);
  });

  it('FR-15.8 FR-16.3 archive actions and other key actions appear in the audit log', async () => {
    await archive('races', [race.id]);
    await archive('races', [race.id], false);
    await call(asAdmin, 'POST', `/races/${race.id}/stations`, {
      number: 5,
      name: 'Last Chance',
      location: null,
      latitude: null,
      longitude: null,
      opensAt: '2026-10-17T08:00',
      closesAt: '2026-10-17T12:00',
      slots: 1,
      notes: null,
      isNetControl: false,
      requiredGear: [],
    });
    const log = (await call(asAdmin, 'GET', '/admin/audit')).json();
    expect(
      log.entries.map((e: { action: string; entityType: string }) => `${e.action} ${e.entityType}`),
    ).toEqual(['create station', 'unarchive race', 'archive race']);
    expect(log.entries[2]).toMatchObject({
      actor: expect.stringContaining('Avery Admin'),
      label: 'Desert Sky 50K',
    });
    const races_ = (
      await call(asAdmin, 'GET', '/admin/audit?entityType=race&action=archive')
    ).json();
    expect(races_.total).toBe(1);
  });

  it('FR-16.3 records create, update and delete across races, stations, assignments, invitations and accounts', async () => {
    const created = (
      await call(asAdmin, 'POST', '/races', {
        name: 'Ridgeline 100K',
        startDate: '2027-06-14',
        endDate: '2027-06-14',
        timeZone: 'America/Denver',
        venue: null,
        trackingSystem: null,
        status: 'planned',
      })
    ).json().id;
    await call(asAdmin, 'PUT', `/races/${created}`, {
      name: 'Ridgeline 100K',
      startDate: '2027-06-14',
      endDate: '2027-06-14',
      timeZone: 'America/Denver',
      venue: 'Ridgeline Trailhead',
      trackingSystem: null,
      status: 'open',
    });
    const station = (
      await call(asAdmin, 'POST', `/races/${created}/stations`, {
        number: 1,
        name: 'Aspen Flats',
        location: null,
        latitude: null,
        longitude: null,
        opensAt: '2027-06-14T06:00',
        closesAt: '2027-06-14T10:00',
        slots: 1,
        notes: null,
        isNetControl: false,
        requiredGear: [],
      })
    ).json().id;
    const assignment = (
      await call(asAdmin, 'POST', `/races/${created}/assignments`, {
        stationId: station,
        userId: parker.id,
        confirmWarnings: true,
      })
    ).json().id;
    await call(asAdmin, 'DELETE', `/races/${created}/assignments/${assignment}`);
    await call(asAdmin, 'DELETE', `/races/${created}/stations/${station}`);
    await call(asAdmin, 'POST', '/invitations', {
      emails: ['new@example.org'],
      role: 'operator',
      raceIds: [],
    });
    await call(asAdmin, 'PATCH', `/users/${parker.id}`, { isAdmin: true });
    await call(asAdmin, 'DELETE', `/races/${created}?confirm=true`);

    const log = (await call(asAdmin, 'GET', '/admin/audit')).json();
    const seen = log.entries
      .map((e: { action: string; entityType: string }) => `${e.action} ${e.entityType}`)
      .reverse();
    expect(seen).toEqual([
      'create race',
      'update race',
      'create station',
      'create assignment',
      'delete assignment',
      'delete station',
      'create invitation',
      'update user',
      'delete race',
    ]);
    const update = log.entries.find(
      (e: { action: string; entityType: string }) =>
        e.action === 'update' && e.entityType === 'race',
    );
    expect(update.changes).toEqual({
      venue: [null, 'Ridgeline Trailhead'],
      status: ['planned', 'open'],
    });
  });

  it('TR-4.10 the application can’t change or delete audit entries', async () => {
    await archive('races', [race.id]);
    expect(await dbErrorMessage(t.db.update(auditLog).set({ label: 'x' }))).toMatch(
      /permission denied/,
    );
    expect(await dbErrorMessage(t.db.delete(auditLog))).toMatch(/permission denied/);
    expect(await dbErrorMessage(t.db.execute(sql`TRUNCATE audit_log`))).toMatch(
      /permission denied/,
    );
  });

  it('FR-16.1 exports operators, races and assignments as CSV, archived ones included', async () => {
    await archive('races', [race.id]);
    const get = (kind: string) => call(asAdmin, 'GET', `/admin/export/${kind}`);
    const races_ = await get('races.csv');
    expect(races_.headers['content-type']).toContain('text/csv');
    expect(races_.body).toContain('"Desert Sky 50K"');
    expect(races_.body).toMatch(/"Desert Sky 50K".*"Yes"\r\n/);
    expect((await get('operators.csv')).body).toContain('"Parker Operator"');
    expect((await get('assignments.csv')).body).toContain('"02 Mesa Top","Parker Operator"');
    expect((await call(asParker, 'GET', '/admin/export/races.csv')).statusCode).toBe(403);
  });
});

describe('organization settings (NFR-3.5)', () => {
  let t: TestContext;
  let asAdmin: SignedIn;

  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(async () => t.close());
  beforeEach(async () => {
    await resetDatabase();
    asAdmin = await signIn(t.app, (await createUser(t.db, { isAdmin: true })).email);
  });

  const settings = {
    organizationName: 'County ARES',
    defaultTimeZone: 'America/Denver',
    tshirtSizes: ['S', 'M', 'L'],
    invitationExpiryDays: 10,
    sessionInactivityMinutes: 45,
    reportEditDays: 21,
  };

  it('an Administrator changes the settings, and the change is audited', async () => {
    const res = await t.app.inject({
      method: 'PUT',
      url: '/api/v1/admin/settings',
      headers: asAdmin.headers,
      payload: settings,
    });
    expect(res.json()).toEqual({ ...settings, requireAdminMfa: false, hasLogo: false });
    const branding = await t.app.inject({ method: 'GET', url: '/api/v1/branding' });
    expect(branding.json()).toEqual({ organizationName: 'County ARES', hasLogo: false });
    const log = (
      await t.app.inject({ method: 'GET', url: '/api/v1/admin/audit', headers: asAdmin.headers })
    ).json();
    expect(log.entries[0]).toMatchObject({
      entityType: 'settings',
      changes: expect.objectContaining({ reportEditDays: [14, 21] }),
    });
  });

  it('validates the settings', async () => {
    const res = await t.app.inject({
      method: 'PUT',
      url: '/api/v1/admin/settings',
      headers: asAdmin.headers,
      payload: { ...settings, defaultTimeZone: 'Mars/Olympus', tshirtSizes: ['M', 'M'] },
    });
    expect(res.statusCode).toBe(400);
    expect(Object.keys(res.json().error.fields).sort()).toEqual(['defaultTimeZone', 'tshirtSizes']);
  });

  it('uploads a raster logo that anyone can load; refuses other files', async () => {
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
      'base64',
    );
    const upload = (name: string, data: Buffer, type: string) => {
      const boundary = 'xLOGOx';
      const body = Buffer.concat([
        Buffer.from(
          `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${name}"\r\nContent-Type: ${type}\r\n\r\n`,
        ),
        data,
        Buffer.from(`\r\n--${boundary}--\r\n`),
      ]);
      return t.app.inject({
        method: 'POST',
        url: '/api/v1/admin/settings/logo',
        headers: {
          ...asAdmin.headers,
          'content-type': `multipart/form-data; boundary=${boundary}`,
        },
        payload: body,
      });
    };
    expect((await upload('logo.png', png, 'image/png')).json().hasLogo).toBe(true);
    const logo = await t.app.inject({ method: 'GET', url: '/api/v1/branding/logo' });
    expect(logo.headers['content-type']).toBe('image/png');
    expect((await upload('notes.txt', Buffer.from('hello'), 'text/plain')).statusCode).toBe(415);
  });
});
