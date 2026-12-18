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
import {
  assignments,
  groupMembers,
  groups,
  organizationSettings,
  events,
  reports,
  type Event,
  type StationRow,
  type User,
  users,
} from '../../db/schema/index.ts';

const DAY = 86_400_000;
const isoDate = (d: Date) => d.toISOString().slice(0, 10);

describe('after-action reports (FR-13)', () => {
  let t: TestContext;
  let event: Event; // yesterday
  let ridgeTop: StationRow;
  let lookout: StationRow;
  let parker: User;
  let asParker: SignedIn;
  let asCoordinator: SignedIn;

  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(async () => t.close());
  beforeEach(async () => {
    await resetDatabase();
    const yesterday = new Date(Date.now() - DAY);
    event = await createEvent(t.db, 'Desert Sky 50K');
    await t.db
      .update(events)
      .set({ startDate: isoDate(yesterday), endDate: isoDate(yesterday), timeZone: 'UTC' })
      .where(eq(events.id, event.id));
    event = (await t.db.select().from(events).where(eq(events.id, event.id)))[0]!;
    const opens = new Date(`${isoDate(yesterday)}T06:00:00Z`);
    const closes = new Date(`${isoDate(yesterday)}T14:00:00Z`);
    ridgeTop = await createStation(t.db, event.id, {
      number: 2,
      name: 'Ridge Top',
      opensAt: opens,
      closesAt: closes,
    });
    lookout = await createStation(t.db, event.id, {
      number: 4,
      name: 'Lookout',
      opensAt: opens,
      closesAt: closes,
    });
    parker = await createUser(t.db, { fullName: 'Parker Operator' });
    await t.db.insert(assignments).values({
      eventId: event.id,
      stationId: ridgeTop.id,
      userId: parker.id,
      startsAt: opens,
      endsAt: closes,
    });
    asParker = await signIn(t.app, parker.email);
    const coordinator = await createUser(t.db);
    await giveEventRole(t.db, coordinator.id, event.id, 'coordinator');
    asCoordinator = await signIn(t.app, coordinator.email);
  });

  const call = (
    as: SignedIn,
    method: 'GET' | 'POST' | 'PUT' | 'DELETE',
    url: string,
    payload?: object,
  ) => t.app.inject({ method, url: `/api/v1${url}`, headers: as.headers, payload });
  const write = (as: SignedIn, stationId: string | null, overrides: object = {}) =>
    call(as, 'POST', `/events/${event.id}/reports`, {
      stationId,
      wentWell: 'Strong signal to net control all day.',
      issues: 'Battery ran low by mid-afternoon.',
      recommendations: null,
      ...overrides,
    });

  it('FR-13.1 FR-13.2 an assigned operator reports on the station they worked', async () => {
    const options = (await call(asParker, 'GET', `/events/${event.id}/report-options`)).json();
    expect(options).toMatchObject({
      reason: null,
      stations: [{ id: ridgeTop.id, name: 'Ridge Top', reportId: null }],
      eventLevel: { allowed: false },
    });
    const res = await write(asParker, ridgeTop.id);
    expect(res.statusCode).toBe(201);
    const report = (await call(asParker, 'GET', `/reports/${res.json().id}`)).json();
    expect(report).toMatchObject({
      event: { name: 'Desert Sky 50K' },
      station: { label: '02 Ridge Top' },
      author: { fullName: 'Parker Operator' },
      wentWell: 'Strong signal to net control all day.',
      canEdit: true,
    });
    expect((await write(asParker, ridgeTop.id)).json().error.code).toBe('REPORT_EXISTS');
  });

  it('FR-13.1 only for stations they worked, and not after a no-show', async () => {
    expect((await write(asParker, lookout.id)).statusCode).toBe(403);
    await t.db.update(assignments).set({ attendance: 'no_show' });
    expect((await write(asParker, ridgeTop.id)).statusCode).toBe(403);
  });

  it('FR-13.3 not before event day', async () => {
    const tomorrow = isoDate(new Date(Date.now() + DAY));
    await t.db
      .update(events)
      .set({ startDate: tomorrow, endDate: tomorrow })
      .where(eq(events.id, event.id));
    const res = await write(asParker, ridgeTop.id);
    expect(res.statusCode).toBe(409);
    expect(res.json().error.message).toContain('event day');
  });

  it('FR-13.7 event managers write an event-level report', async () => {
    expect((await write(asParker, null)).statusCode).toBe(403);
    const res = await write(asCoordinator, null);
    expect(res.statusCode).toBe(201);
    expect(
      (await call(asCoordinator, 'GET', `/reports/${res.json().id}`)).json().station,
    ).toBeNull();
  });

  it('FR-13.4 the author edits within the edit window only', async () => {
    const { id } = (await write(asParker, ridgeTop.id)).json();
    const change = (as: SignedIn) =>
      call(as, 'PUT', `/reports/${id}`, {
        wentWell: 'Updated.',
        issues: null,
        recommendations: null,
      });
    expect((await change(asParker)).statusCode).toBe(200);
    expect((await change(asCoordinator)).statusCode).toBe(403);
    // Submitted 15 days ago, past the default 14-day window.
    await t.db.update(reports).set({ createdAt: new Date(Date.now() - 15 * DAY) });
    expect((await change(asParker)).json().error.code).toBe('EDIT_WINDOW_CLOSED');
    // The window is a setting.
    await t.db.update(organizationSettings).set({ reportEditDays: 30 });
    expect((await call(asParker, 'GET', `/reports/${id}`)).json().canEdit).toBe(true);
  });

  it('FR-13.2 attaches files to a report; readers download them', async () => {
    const { id } = (await write(asParker, ridgeTop.id)).json();
    const boundary = 'xBOUNDARYx';
    const body = `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="log.txt"\r\nContent-Type: text/plain\r\n\r\n0612 bib 101 through\r\n--${boundary}--\r\n`;
    const upload = await t.app.inject({
      method: 'POST',
      url: `/api/v1/reports/${id}/files`,
      headers: { ...asParker.headers, 'content-type': `multipart/form-data; boundary=${boundary}` },
      payload: body,
    });
    expect(upload.statusCode).toBe(201);
    // Shared with all members (FR-13.5), so any operator can read it.
    await t.db.update(events).set({ reportsShared: true }).where(eq(events.id, event.id));
    const reader = await signIn(t.app, (await createUser(t.db)).email);
    const report = (await call(reader, 'GET', `/reports/${id}`)).json();
    expect(report.files).toEqual([expect.objectContaining({ name: 'log.txt' })]);
    const download = await call(reader, 'GET', `/reports/${id}/files/${report.files[0].id}`);
    expect(download.body).toContain('bib 101');
    // Report attachments aren't event documentation.
    expect((await call(reader, 'GET', `/events/${event.id}/files`)).json().files).toEqual([]);
  });

  it('FR-13.5 FR-13.9 the event’s team, managers and group read its reports, everyone once shared; Event Organizers can’t', async () => {
    const { id } = (await write(asParker, ridgeTop.id)).json();
    const other = await signIn(t.app, (await createUser(t.db)).email);
    expect((await call(other, 'GET', `/reports/${id}`)).statusCode).toBe(404);
    expect((await call(other, 'GET', '/reports')).json().total).toBe(0);
    expect((await call(asCoordinator, 'GET', `/reports/${id}`)).statusCode).toBe(200);

    // Members of the group that owns the event (FR-17.10).
    const [group] = await t.db.insert(groups).values({ name: 'Desert Rats' }).returning();
    const member = await createUser(t.db);
    await t.db.insert(groupMembers).values({ groupId: group!.id, userId: member.id });
    await t.db
      .update(events)
      .set({ ownerId: null, ownerGroupId: group!.id })
      .where(eq(events.id, event.id));
    const asMember = await signIn(t.app, member.email);
    expect((await call(asMember, 'GET', `/reports/${id}`)).statusCode).toBe(200);

    // Shared with all members.
    await t.db.update(events).set({ reportsShared: true }).where(eq(events.id, event.id));
    expect((await call(other, 'GET', `/reports/${id}`)).statusCode).toBe(200);
    const org = await createUser(t.db, { kind: 'organizer' });
    await giveEventRole(t.db, org.id, event.id, 'organizer');
    const asOrg = await signIn(t.app, org.email);
    expect((await call(asOrg, 'GET', `/reports/${id}`)).statusCode).toBe(403);
    expect((await call(asOrg, 'GET', '/reports')).statusCode).toBe(403);
  });

  it('FR-13.6 TR-4.8 filters by event, station, author and date, and searches the text', async () => {
    await write(asParker, ridgeTop.id);
    await write(asCoordinator, null, { wentWell: 'Generator worked well.', issues: null });
    const list = async (query: string) =>
      (await call(asParker, 'GET', `/reports?${query}`)).json() as {
        total: number;
        reports: { station: { label: string } | null }[];
      };
    expect((await list('')).total).toBe(2);
    expect((await list(`stationId=${ridgeTop.id}`)).reports).toEqual([
      expect.objectContaining({ station: expect.objectContaining({ label: '02 Ridge Top' }) }),
    ]);
    expect((await list(`authorId=${parker.id}`)).total).toBe(1);
    expect(
      (await list(`eventId=${event.id}&from=${event.startDate}&until=${event.startDate}`)).total,
    ).toBe(2);
    expect((await list('until=2000-01-01')).total).toBe(0);
    // Stemmed search: "batteries" finds "Battery".
    expect((await list('q=batteries')).reports).toEqual([
      expect.objectContaining({ station: expect.objectContaining({ label: '02 Ridge Top' }) }),
    ]);
    expect((await list('q=generator')).total).toBe(1);
    const filters = (await call(asParker, 'GET', `/reports/filters?eventId=${event.id}`)).json();
    expect(filters.events).toEqual([expect.objectContaining({ name: 'Desert Sky 50K' })]);
    expect(filters.stations).toEqual([{ id: ridgeTop.id, label: '02 Ridge Top' }]);
    expect(filters.authors).toHaveLength(2);
  });

  it('FR-4.11 reports count as history when deleting an event', async () => {
    await t.db.delete(assignments);
    await write(asCoordinator, null);
    const [owner] = await t.db.select().from(users).where(eq(users.id, event.ownerId!));
    const eventAdmin = await signIn(t.app, owner!.email);
    expect((await call(eventAdmin, 'DELETE', `/events/${event.id}`)).statusCode).toBe(409);
  });
});
