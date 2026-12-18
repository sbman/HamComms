import { and, eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import {
  createEvent,
  createStation,
  createTestApp,
  createUser,
  OTHER_EVENT_TYPE,
  resetDatabase,
  signIn,
  testConfig,
  type SignedIn,
  type TestContext,
} from '../../../test/helpers.ts';
import { closeDb, createDb } from '../../db/client.ts';
import {
  assignments,
  auditLog,
  emailChangeTokens,
  eventRequests,
  invitations,
  events,
  files,
  gearCategories,
  gearItems,
  groupMembers,
  groups,
  historyEntries,
  passwordResetTokens,
  reports,
  sessions,
  stations,
  users,
  type User,
} from '../../db/schema/index.ts';
import { purgeAudit } from '../../lib/purge-audit.ts';
import { createStorage } from '../../storage/storage.ts';
import { expireShortLivedRecords } from './retention.jobs.ts';

const YEAR = 365 * 86_400_000;
const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000);
const dateYearsAgo = (years: number) =>
  new Date(Date.now() - years * YEAR).toISOString().slice(0, 10);

describe('privacy and policies (FR-21)', () => {
  let t: TestContext;
  let admin: SignedIn;
  let parker: User;
  let asParker: SignedIn;

  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(async () => t.close());
  beforeEach(async () => {
    await resetDatabase();
    admin = await signIn(t.app, (await createUser(t.db, { isAdmin: true })).email);
    parker = await createUser(t.db, {
      fullName: 'Parker Operator',
      callsign: 'N2OPA',
      email: 'parker@example.org',
      mobilePhone: '(555) 010-0101',
      homeLabel: 'Golden',
      homeLatitude: 39.76,
      homeLongitude: -105.22,
    });
    asParker = await signIn(t.app, parker.email);
    t.emails.length = 0;
  });

  const call = (
    as: SignedIn | null,
    method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE',
    url: string,
    payload?: object,
  ) => t.app.inject({ method, url: `/api/v1${url}`, headers: as?.headers, payload });

  it('FR-21.1 the privacy policy and terms of use are readable by anyone', async () => {
    const privacy = await call(null, 'GET', '/privacy');
    expect(privacy.statusCode).toBe(200);
    expect(privacy.json()).toMatchObject({ version: 1 });
    expect(privacy.json().body).toContain('Former member');
    expect(privacy.json().body).not.toMatch(/\[|<table/);
    expect((await call(null, 'GET', '/terms')).statusCode).toBe(200);
  });

  it('FR-21.2 a changed version of the terms must be accepted before making changes', async () => {
    const published = await call(admin, 'POST', '/admin/agreements', {
      kind: 'terms',
      body: '<h2>Terms</h2><p>Version two.</p>',
    });
    expect(published.statusCode).toBe(201);
    const session = await call(asParker, 'GET', '/auth/session');
    expect(session.json().user).toMatchObject({ termsNeeded: true });
    // Reading works; changing waits.
    expect((await call(asParker, 'GET', '/profile')).statusCode).toBe(200);
    const blocked = await call(asParker, 'PATCH', '/profile', { fullName: 'Parker Q Operator' });
    expect(blocked.statusCode).toBe(403);
    expect(blocked.json().error.code).toBe('TERMS_NEEDED');
    expect((await call(asParker, 'POST', '/terms/accept', { version: 1 })).statusCode).toBe(409);
    expect((await call(asParker, 'POST', '/terms/accept', { version: 2 })).statusCode).toBe(200);
    expect((await call(asParker, 'GET', '/auth/session')).json().user.termsNeeded).toBeUndefined();
    expect(
      (await call(asParker, 'PATCH', '/profile', { fullName: 'Parker Q Operator' })).statusCode,
    ).toBe(200);
  });

  it('FR-21.3 downloads your own data, including your home location, and nobody else’s', async () => {
    const other = await createUser(t.db, { email: 'someone.else@example.org' });
    const generator = (
      await t.db.select().from(gearCategories).where(eq(gearCategories.name, 'Generator'))
    )[0]!;
    await t.db.insert(gearItems).values({ userId: parker.id, categoryId: generator.id });
    const event = await createEvent(t.db, 'Ridgeline 100K', undefined, { status: 'completed' });
    const station = await createStation(t.db, event.id);
    await t.db.insert(assignments).values([
      {
        eventId: event.id,
        stationId: station.id,
        userId: parker.id,
        startsAt: station.opensAt,
        endsAt: station.closesAt,
      },
      {
        eventId: event.id,
        stationId: station.id,
        userId: other.id,
        startsAt: station.opensAt,
        endsAt: station.closesAt,
      },
    ]);
    const res = await call(asParker, 'GET', '/profile/export');
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-disposition']).toMatch(/attachment; filename="hamcomms-data-/);
    const data = res.json();
    expect(data.profile).toMatchObject({
      callsign: 'N2OPA',
      homeLocation: { label: 'Golden', latitude: 39.76, longitude: -105.22 },
    });
    expect(data.gear).toEqual([expect.objectContaining({ categoryName: 'Generator' })]);
    expect(data.assignments).toEqual([expect.objectContaining({ event: 'Ridgeline 100K' })]);
    expect(data.history).toHaveLength(1);
    expect(JSON.stringify(data)).not.toContain('someone.else@example.org');
  });

  it('FR-21.4 TR-5.2 closing an account empties it, ends its sessions and keeps its history as “Former member”', async () => {
    const ownerAccount = await createUser(t.db, {
      isEventAdmin: true,
      email: 'ea@example.org',
      fullName: 'Ellis Eventadmin',
    });
    const past = await createEvent(t.db, 'Past Race', null, {
      status: 'completed',
      startDate: '2025-06-01',
      endDate: '2025-06-01',
    });
    const future = await createEvent(t.db, 'Future Race', null, {
      startDate: '2099-06-01',
      endDate: '2099-06-01',
    });
    const owned = await createEvent(t.db, 'Ellis Owns', ownerAccount.id);
    const pastStation = await createStation(t.db, past.id);
    const futureStation = await createStation(t.db, future.id, {
      opensAt: new Date('2099-06-01T12:00:00Z'),
      closesAt: new Date('2099-06-01T20:00:00Z'),
    });
    await t.db.insert(assignments).values([
      {
        eventId: past.id,
        stationId: pastStation.id,
        userId: ownerAccount.id,
        startsAt: pastStation.opensAt,
        endsAt: pastStation.closesAt,
      },
      {
        eventId: future.id,
        stationId: futureStation.id,
        userId: ownerAccount.id,
        startsAt: futureStation.opensAt,
        endsAt: futureStation.closesAt,
      },
    ]);
    await t.db.insert(eventRequests).values({
      eventId: past.id,
      userId: ownerAccount.id,
      status: 'assigned',
      availability: 'available',
      notes: 'I live next to the start.',
    });
    await t.db.insert(invitations).values({
      email: 'ea@example.org',
      role: 'operator',
      tokenHash: 'used-invitation',
      expiresAt: new Date(),
      acceptedAt: new Date(),
      acceptedUserId: ownerAccount.id,
    });
    await t.db.insert(reports).values({
      eventId: past.id,
      stationId: pastStation.id,
      stationLabel: 'Ridge Top',
      authorId: ownerAccount.id,
      wentWell: 'Good radios.',
    });
    const asEllis = await signIn(t.app, ownerAccount.email);

    const wrong = await call(asEllis, 'POST', '/profile/close', { password: 'not-my-password' });
    expect(wrong.statusCode).toBe(400);
    t.emails.length = 0;
    const res = await call(asEllis, 'POST', '/profile/close', {
      password: 'correct-horse-battery',
    });
    expect(res.statusCode).toBe(200);
    expect(t.emails[0]).toMatchObject({
      to: 'ea@example.org',
      subject: 'Your HamComms account is closed',
    });

    const [row] = await t.db.select().from(users).where(eq(users.id, ownerAccount.id));
    expect(row).toMatchObject({
      fullName: 'Former member',
      callsign: null,
      mobilePhone: null,
      homeLatitude: null,
      isEventAdmin: false,
    });
    expect(row!.email).not.toContain('ea@example.org');
    expect(row!.closedAt).not.toBeNull();
    expect(await t.db.select().from(sessions).where(eq(sessions.userId, ownerAccount.id))).toEqual(
      [],
    );
    expect((await call(asEllis, 'GET', '/auth/session')).json().user).toBeNull();
    // Their event has no owner now (FR-1.17); the future shift is gone, the worked one stays.
    expect(
      (await t.db.select().from(events).where(eq(events.id, owned.id)))[0]!.ownerId,
    ).toBeNull();
    const left = await t.db
      .select()
      .from(assignments)
      .where(eq(assignments.userId, ownerAccount.id));
    expect(left.map((a) => a.eventId)).toEqual([past.id]);
    // Nothing else identifies them: kept requests lose their notes, the invitation its address.
    const [kept] = await t.db
      .select()
      .from(eventRequests)
      .where(eq(eventRequests.userId, ownerAccount.id));
    expect(kept!.notes).toBeNull();
    const accepted = await t.db
      .select()
      .from(invitations)
      .where(eq(invitations.acceptedUserId, ownerAccount.id));
    expect(accepted[0]!.email).not.toContain('ea@example.org');
    // The report reads "Former member".
    const reportList = await call(admin, 'GET', `/reports?eventId=${past.id}`);
    expect(JSON.stringify(reportList.json())).toContain('Former member');
    expect(JSON.stringify(reportList.json())).not.toContain('Ellis');
    // FR-15.16: the audit entry has the name only.
    const [entry] = await t.db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.action, 'close'), eq(auditLog.entityId, ownerAccount.id)));
    expect(entry!.label).toMatch(/^Ellis Eventadmin \(N\d+TST\)$/);
    expect(entry!.changes).toEqual({});
    // Signing in with the old address doesn't work.
    const login = await call(null, 'POST', '/auth/login', {
      email: 'ea@example.org',
      password: 'correct-horse-battery',
    });
    expect(login.statusCode).toBe(401);
  });

  it('FR-21.4 the last Administrator and a group’s only Group Manager can’t close their accounts', async () => {
    const onlyAdmin = await t.db.select().from(users).where(eq(users.isAdmin, true));
    const asAdmin = admin;
    expect(onlyAdmin).toHaveLength(1);
    const res = await call(asAdmin, 'POST', '/profile/close', {
      password: 'correct-horse-battery',
    });
    expect(res.statusCode).toBe(409);

    const manager = await createUser(t.db, { isEventAdmin: true });
    const [group] = await t.db
      .insert(groups)
      .values({ name: 'Front Range Volunteers' })
      .returning();
    await t.db
      .insert(groupMembers)
      .values({ groupId: group!.id, userId: manager.id, role: 'manager' });
    const asManager = await signIn(t.app, manager.email);
    expect((await call(asManager, 'GET', '/profile/close')).json().blocked).toMatch(
      /only Group Manager of Front Range Volunteers/,
    );
  });

  it('FR-21.5 members report an event, group or member; Administrators are emailed and resolve it', async () => {
    const event = await createEvent(t.db, 'Ridgeline 100K');
    await createUser(t.db, { callsign: 'N3OPB', fullName: 'Quinn Operator' });
    const res = await call(asParker, 'POST', '/member-reports', {
      subjectType: 'member',
      subject: 'n3opb',
      explanation: 'Sent me messages using my phone number from the team list.',
    });
    expect(res.statusCode).toBe(201);
    expect(
      t.emails.some((e) => e.subject === 'Report to Administrators: Quinn Operator (N3OPB)'),
    ).toBe(true);
    expect(
      (
        await call(asParker, 'POST', '/member-reports', {
          subjectType: 'event',
          subject: event.id,
          explanation: 'This event looks like spam.',
        })
      ).statusCode,
    ).toBe(201);
    expect(
      (
        await call(asParker, 'POST', '/member-reports', {
          subjectType: 'member',
          subject: 'N0NONE',
          explanation: 'Nobody has this callsign.',
        })
      ).statusCode,
    ).toBe(404);

    expect((await call(asParker, 'GET', '/admin/member-reports')).statusCode).toBe(403);
    const list = await call(admin, 'GET', '/admin/member-reports');
    expect(list.json().reports).toHaveLength(2);
    const [first] = list.json().reports;
    expect(first).toMatchObject({ reporter: 'Parker Operator (N2OPA)', resolvedAt: null });
    const resolved = await call(admin, 'POST', `/admin/member-reports/${first.id}/resolve`, {
      resolution: 'Spoke to the Event Administrator.',
    });
    expect(resolved.statusCode).toBe(200);
    expect((await call(admin, 'GET', '/admin/member-reports')).json().reports).toHaveLength(1);
  });
});

describe('data retention (FR-15.9–FR-15.16)', () => {
  let t: TestContext;
  let admin: SignedIn;
  let owner: User;

  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(async () => t.close());
  beforeEach(async () => {
    await resetDatabase();
    admin = await signIn(t.app, (await createUser(t.db, { isAdmin: true })).email);
    owner = await createUser(t.db, { isEventAdmin: true, email: 'owner@example.org' });
    t.emails.length = 0;
  });

  const call = (
    as: SignedIn,
    method: 'GET' | 'POST' | 'PUT' | 'DELETE',
    url: string,
    payload?: object,
  ) => t.app.inject({ method, url: `/api/v1${url}`, headers: as.headers, payload });
  const view = async () => (await call(admin, 'GET', '/admin/retention')).json();

  it('FR-15.10 FR-15.11 lists events due for archiving, and archives them in bulk', async () => {
    const old = await createEvent(t.db, 'Old Completed', owner.id, {
      status: 'completed',
      startDate: dateYearsAgo(2),
      endDate: dateYearsAgo(2),
    });
    await createEvent(t.db, 'Recent Completed', owner.id, {
      status: 'completed',
      startDate: dateYearsAgo(0.5),
      endDate: dateYearsAgo(0.5),
    });
    await createEvent(t.db, 'Old Planned', owner.id, {
      status: 'planned',
      startDate: dateYearsAgo(2),
      endDate: dateYearsAgo(2),
    });
    const due = await view();
    expect(due.policy).toEqual({
      archiveAfterMonths: 12,
      removeAfterYears: 5,
      dormantAfterYears: 3,
      auditKeepYears: 3,
      noticeDays: 30,
    });
    expect(due.toArchive.map((e: { name: string }) => e.name)).toEqual(['Old Completed']);
    const res = await call(admin, 'POST', '/admin/retention/archive', { ids: [old.id] });
    expect(res.json()).toEqual({ changed: 1 });
    expect((await view()).toArchive).toEqual([]);
  });

  it('FR-15.12 FR-15.13 TR-4.15 FR-15.16 removal waits for its notice, then leaves no rows or files, and keeps operators’ history', async () => {
    const storage = createStorage(testConfig());
    const event = await createEvent(t.db, 'Ancient Race', owner.id, {
      status: 'completed',
      startDate: dateYearsAgo(6),
      endDate: dateYearsAgo(6),
      archivedAt: new Date(),
      countryCode: 'US',
      regionName: 'Colorado',
      county: 'Clear Creek County',
    });
    const station = await createStation(t.db, event.id, { name: 'Ridge Top', number: 3 });
    const worker = await createUser(t.db, { fullName: 'Worked It' });
    const noShow = await createUser(t.db, { fullName: 'No Show' });
    await t.db.insert(assignments).values([
      {
        eventId: event.id,
        stationId: station.id,
        userId: worker.id,
        startsAt: station.opensAt,
        endsAt: station.closesAt,
        attendance: 'worked',
      },
      {
        eventId: event.id,
        stationId: station.id,
        userId: noShow.id,
        startsAt: station.opensAt,
        endsAt: station.closesAt,
        attendance: 'no_show',
      },
    ]);
    const stored = await storage.put(Buffer.from('route map'), { extension: 'txt' });
    await t.db.insert(files).values({
      eventId: event.id,
      originalName: 'map.txt',
      contentType: 'text/plain',
      sizeBytes: 9,
      storageKey: stored.key,
    });

    let due = await view();
    expect(due.toRemove).toEqual([
      expect.objectContaining({ name: 'Ancient Race', removable: false, noticeSentAt: null }),
    ]);
    // Not removable before the notice.
    expect(
      (await call(admin, 'POST', '/admin/retention/remove', { ids: [event.id] })).json(),
    ).toEqual({ changed: 0 });

    // The notice goes to its Event Administrator; nothing is removed by it.
    expect(
      (await call(admin, 'POST', '/admin/retention/notices')).json().sent,
    ).toBeGreaterThanOrEqual(1);
    expect(t.emails).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          to: 'owner@example.org',
          subject: 'Ancient Race will be removed from HamComms',
        }),
      ]),
    );
    expect(await t.db.select().from(events).where(eq(events.id, event.id))).toHaveLength(1);

    await t.db
      .update(events)
      .set({ removalNoticeSentAt: daysAgo(31) })
      .where(eq(events.id, event.id));
    due = await view();
    expect(due.toRemove[0]).toMatchObject({ removable: true });
    expect(
      (await call(admin, 'POST', '/admin/retention/remove', { ids: [event.id] })).json(),
    ).toEqual({ changed: 1 });

    expect(await t.db.select().from(events).where(eq(events.id, event.id))).toEqual([]);
    expect(await t.db.select().from(stations).where(eq(stations.eventId, event.id))).toEqual([]);
    expect(await t.db.select().from(files).where(eq(files.storageKey, stored.key))).toEqual([]);
    expect(await storage.exists(stored.key)).toBe(false);
    // FR-15.12: the operator who worked keeps a short entry; the no-show doesn't.
    const kept = await t.db.select().from(historyEntries);
    expect(kept).toEqual([
      expect.objectContaining({
        userId: worker.id,
        eventName: 'Ancient Race',
        stationName: '03 Ridge Top',
        eventTypeName: 'Other',
        region: expect.stringContaining('Clear Creek County'),
      }),
    ]);
    const asWorker = await signIn(t.app, worker.email);
    expect((await call(asWorker, 'GET', '/history/mine')).json().entries).toEqual([
      expect.objectContaining({ source: 'removed', eventName: 'Ancient Race' }),
    ]);
    // FR-15.16: names and counts only.
    const [entry] = await t.db.select().from(auditLog).where(eq(auditLog.action, 'remove'));
    expect(entry).toMatchObject({
      label: 'Ancient Race',
      changes: { stations: 1, assignments: 2, historyEntries: 1, reports: 0, files: 1 },
    });
  });

  it('FR-15.14 an exempt event stays out of the removal list until the exemption is lifted', async () => {
    const event = await createEvent(t.db, 'Notable Race', null, {
      status: 'completed',
      startDate: dateYearsAgo(6),
      endDate: dateYearsAgo(6),
      archivedAt: new Date(),
    });
    expect((await view()).toRemove).toEqual([expect.objectContaining({ removable: true })]); // nobody to notify
    expect(
      (
        await call(admin, 'PUT', `/admin/retention/exempt/${event.id}`, {
          reason: 'First race of the club',
        })
      ).statusCode,
    ).toBe(200);
    let due = await view();
    expect(due.toRemove).toEqual([]);
    expect(due.exempt).toEqual([
      expect.objectContaining({ name: 'Notable Race', reason: 'First race of the club' }),
    ]);
    expect(
      (await call(admin, 'POST', '/admin/retention/remove', { ids: [event.id] })).json(),
    ).toEqual({ changed: 0 });
    await call(admin, 'DELETE', `/admin/retention/exempt/${event.id}`);
    due = await view();
    expect(due.toRemove).toHaveLength(1);
  });

  it('FR-15.15 dormant accounts are warned, kept by signing in, and closed only after the notice', async () => {
    const dormant = await createUser(t.db, {
      email: 'dormant@example.org',
      lastLoginAt: new Date(Date.now() - 4 * YEAR),
    });
    let due = await view();
    expect(due.toClose).toEqual([
      expect.objectContaining({ id: dormant.id, closable: false, noticeSentAt: null }),
    ]);
    await call(admin, 'POST', '/admin/retention/notices');
    expect(t.emails).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          to: 'dormant@example.org',
          subject: 'Your HamComms account will be closed unless you sign in',
        }),
      ]),
    );
    expect(
      (await call(admin, 'POST', '/admin/retention/close', { ids: [dormant.id] })).json(),
    ).toEqual({ changed: 0 });

    // Signing in keeps it open.
    await t.app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email: 'dormant@example.org', password: 'correct-horse-battery' },
    });
    expect((await view()).toClose).toEqual([]);

    await t.db
      .update(users)
      .set({ lastLoginAt: new Date(Date.now() - 4 * YEAR), closureNoticeSentAt: daysAgo(31) })
      .where(eq(users.id, dormant.id));
    due = await view();
    expect(due.toClose[0]).toMatchObject({ closable: true });
    expect(
      (await call(admin, 'POST', '/admin/retention/close', { ids: [dormant.id] })).json(),
    ).toEqual({ changed: 1 });
    const [row] = await t.db.select().from(users).where(eq(users.id, dormant.id));
    expect(row).toMatchObject({ fullName: 'Former member' });
  });

  it('FR-15.2 nothing is archived, removed or closed without an Administrator; only short-lived records expire', async () => {
    const event = await createEvent(t.db, 'Ancient', null, {
      status: 'completed',
      startDate: dateYearsAgo(6),
      endDate: dateYearsAgo(6),
      archivedAt: new Date(),
    });
    const dormant = await createUser(t.db, {
      lastLoginAt: new Date(Date.now() - 4 * YEAR),
      closureNoticeSentAt: daysAgo(90),
    });
    const user = await createUser(t.db);
    await signIn(t.app, user.email);
    await t.db.insert(sessions).values({
      id: 'expired-session',
      userId: user.id,
      csrfToken: 'x',
      expiresAt: daysAgo(1),
      lastSeenAt: daysAgo(2),
    });
    await t.db.insert(passwordResetTokens).values([
      {
        userId: user.id,
        tokenHash: 'used',
        expiresAt: new Date(Date.now() + 3_600_000),
        usedAt: new Date(),
      },
      { userId: user.id, tokenHash: 'live', expiresAt: new Date(Date.now() + 3_600_000) },
    ]);
    await t.db.insert(emailChangeTokens).values({
      userId: user.id,
      oldEmail: user.email,
      newEmail: 'new@example.org',
      tokenHash: 'old',
      expiresAt: daysAgo(1),
    });

    await expireShortLivedRecords(t.db);
    expect(await t.db.select().from(sessions).where(eq(sessions.id, 'expired-session'))).toEqual(
      [],
    );
    expect((await t.db.select().from(sessions).where(eq(sessions.userId, user.id))).length).toBe(1);
    expect((await t.db.select().from(passwordResetTokens)).map((r) => r.tokenHash)).toEqual([
      'live',
    ]);
    expect(await t.db.select().from(emailChangeTokens)).toEqual([]);
    // The event and the dormant account are untouched.
    expect(await t.db.select().from(events).where(eq(events.id, event.id))).toHaveLength(1);
    expect(
      (await t.db.select().from(users).where(eq(users.id, dormant.id)))[0]!.closedAt,
    ).toBeNull();
  });

  it('TR-4.16 purge-audit removes entries past the retention period, as the owner role', async () => {
    const ownerDb = createDb(inject('ownerDatabaseUrl'));
    try {
      await ownerDb.insert(auditLog).values([
        {
          actorLabel: 'Old',
          action: 'create',
          entityType: 'event',
          label: 'Old entry',
          createdAt: new Date(Date.now() - 4 * YEAR),
        },
        { actorLabel: 'New', action: 'create', entityType: 'event', label: 'New entry' },
      ]);
      // The app's role can't delete audit rows (TR-4.10).
      await expect(t.db.execute(sql`DELETE FROM audit_log`)).rejects.toThrow();
      expect(await purgeAudit(ownerDb)).toBe(1);
      const labels = (await t.db.select({ label: auditLog.label }).from(auditLog)).map(
        (r) => r.label,
      );
      expect(labels).toContain('New entry');
      expect(labels).not.toContain('Old entry');
    } finally {
      await closeDb(ownerDb);
    }
  });
});

describe('Event Administrators’ own records (FR-15.1, FR-15.4, FR-15.7, FR-16.1, FR-16.4, FR-14.3, FR-14.6)', () => {
  let t: TestContext;
  let ellis: User;
  let asEllis: SignedIn;
  let mine: { id: string };
  let theirs: { id: string };

  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(async () => t.close());
  beforeEach(async () => {
    await resetDatabase();
    ellis = await createUser(t.db, { isEventAdmin: true, fullName: 'Ellis Eventadmin' });
    asEllis = await signIn(t.app, ellis.email);
    const rowan = await createUser(t.db, { isEventAdmin: true });
    const asRowan = await signIn(t.app, rowan.email);
    // Made through the API so the audit log has entries for each.
    const create = async (as: SignedIn, name: string) =>
      (
        await t.app.inject({
          method: 'POST',
          url: '/api/v1/events',
          headers: as.headers,
          payload: {
            name,
            startDate: '2026-01-10',
            endDate: '2026-01-10',
            timeZone: 'America/Denver',
            venue: null,
            trackingMethod: null,
            eventTypeId: OTHER_EVENT_TYPE,
            status: 'planned',
          },
        })
      ).json() as { id: string };
    mine = await create(asEllis, 'Ellis Race');
    theirs = await create(asRowan, 'Rowan Race');
    asEllis = await signIn(t.app, ellis.email);
    const station = await t.app.inject({
      method: 'POST',
      url: `/api/v1/events/${mine.id}/stations`,
      headers: asEllis.headers,
      payload: {
        number: 1,
        name: 'Ridge Top',
        location: null,
        latitude: null,
        longitude: null,
        opensAt: '2026-01-10T07:00',
        closesAt: '2026-01-10T15:00',
        slots: 2,
        notes: null,
        isNetControl: false,
        isMobile: false,
        requiredGear: [],
      },
    });
    expect(station.statusCode).toBe(201);
  });

  const call = (as: SignedIn, method: 'GET' | 'POST' | 'DELETE', url: string, payload?: object) =>
    t.app.inject({ method, url: `/api/v1${url}`, headers: as.headers, payload });

  it('FR-16.4 Event Administrators read the audit entries of their own events only', async () => {
    const res = await call(asEllis, 'GET', '/admin/audit');
    expect(res.statusCode).toBe(200);
    const labels = res.json().entries.map((e: { label: string }) => e.label);
    expect(labels).toEqual(expect.arrayContaining(['Ellis Race', 'Ellis Race: 01 Ridge Top']));
    expect(labels.join(' ')).not.toContain('Rowan');
    const operator = await signIn(t.app, (await createUser(t.db)).email);
    expect((await call(operator, 'GET', '/admin/audit')).statusCode).toBe(403);
  });

  it('FR-15.1 FR-15.4 FR-15.7 Event Administrators archive their own events and see only those in the archive', async () => {
    expect(
      (
        await call(asEllis, 'POST', '/admin/archive', {
          type: 'events',
          ids: [theirs.id],
          archived: true,
        })
      ).statusCode,
    ).toBe(403);
    expect(
      (
        await call(asEllis, 'POST', '/admin/archive', {
          type: 'events',
          ids: [mine.id],
          archived: true,
        })
      ).json(),
    ).toEqual({ changed: 1 });
    await t.db.update(events).set({ archivedAt: new Date() }).where(eq(events.id, theirs.id));
    const archive = await call(asEllis, 'GET', '/admin/archive?type=events');
    expect(archive.json().records.map((r: { title: string }) => r.title)).toEqual(['Ellis Race']);
    expect((await call(asEllis, 'GET', '/admin/archive?type=users')).statusCode).toBe(403);
  });

  it('FR-16.1 Event Administrators export their own events, archived ones too', async () => {
    await t.db.update(events).set({ archivedAt: new Date() }).where(eq(events.id, mine.id));
    const csv = await call(asEllis, 'GET', '/admin/export/events.csv');
    expect(csv.statusCode).toBe(200);
    expect(csv.body).toContain('Ellis Race');
    expect(csv.body).not.toContain('Rowan Race');
    expect(
      (await call(asEllis, 'GET', `/admin/export/events.csv?eventId=${theirs.id}`)).statusCode,
    ).toBe(403);
  });

  it('FR-14.3 FR-14.6 managers see the history of operators who requested their events; operators add self-reported entries', async () => {
    const parker = await createUser(t.db, { fullName: 'Parker Operator' });
    const asParker = await signIn(t.app, parker.email);
    const added = await call(asParker, 'POST', '/history/mine', {
      eventName: 'County Fair 2019',
      eventDate: '2019-08-01',
      stationName: 'Gate 2',
      notes: null,
    });
    expect(added.statusCode).toBe(201);
    expect((await call(asParker, 'GET', '/history/mine')).json().entries).toEqual([
      expect.objectContaining({ source: 'self', eventName: 'County Fair 2019' }),
    ]);

    expect((await call(asEllis, 'GET', `/operators/${parker.id}/history`)).statusCode).toBe(403);
    await t.db.update(events).set({ status: 'open' }).where(eq(events.id, mine.id));
    await t.db
      .insert(eventRequests)
      .values({ eventId: mine.id, userId: parker.id, availability: 'available' });
    const seen = await call(asEllis, 'GET', `/operators/${parker.id}/history`);
    expect(seen.statusCode).toBe(200);
    expect(seen.json().entries).toHaveLength(1);

    expect((await call(asParker, 'DELETE', `/history/mine/${added.json().id}`)).statusCode).toBe(
      200,
    );
    expect((await call(asParker, 'GET', '/history/mine')).json().entries).toEqual([]);
  });
});
