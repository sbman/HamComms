import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  createEvent,
  createStation,
  createTestApp,
  createUser,
  OTHER_EVENT_TYPE,
  resetDatabase,
  signIn,
  tokenFromEmail,
  type SignedIn,
  type TestContext,
} from '../../../test/helpers.ts';
import { auditLog, events, groupMembers, groups, users, type User } from '../../db/schema/index.ts';

describe('groups (FR-17.1–FR-17.14)', () => {
  let t: TestContext;
  let ellis: User;
  let asEllis: SignedIn;
  let rowan: User;
  let asRowan: SignedIn;
  let parker: User;
  let asParker: SignedIn;
  let asQuinn: SignedIn;
  let asAdmin: SignedIn;

  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(async () => t.close());
  beforeEach(async () => {
    await resetDatabase();
    t.emails.length = 0;
    ellis = await createUser(t.db, { isEventAdmin: true, fullName: 'Ellis Eventadmin' });
    rowan = await createUser(t.db, { isEventAdmin: true, fullName: 'Rowan Eventadmin' });
    parker = await createUser(t.db, {
      fullName: 'Parker Operator',
      callsign: 'N2OPA',
      groupContactSharing: true,
    });
    asEllis = await signIn(t.app, ellis.email);
    asRowan = await signIn(t.app, rowan.email);
    asParker = await signIn(t.app, parker.email);
    asQuinn = await signIn(t.app, (await createUser(t.db, { callsign: 'N3OPB' })).email);
    asAdmin = await signIn(t.app, (await createUser(t.db, { isAdmin: true })).email);
  });

  const call = (
    as: SignedIn,
    method: 'GET' | 'POST' | 'PUT' | 'DELETE',
    url: string,
    payload?: object,
  ) => t.app.inject({ method, url: `/api/v1${url}`, headers: as.headers, payload });
  const team = {
    name: 'Front Range Volunteers',
    description: 'Rides and parades.',
    countryCode: 'us',
    regionName: 'Colorado',
    county: 'Jefferson County',
    website: '',
    contactEmail: '',
    joinPolicy: 'approval',
  };
  const startTeam = async (as = asEllis, overrides: object = {}) =>
    (await call(as, 'POST', '/groups', { ...team, ...overrides })).json().id as string;
  const eventNames = async (as: SignedIn) =>
    (await call(as, 'GET', '/events')).json().events.map((e: { name: string }) => e.name);

  it('FR-17.2 FR-17.3 an Event Administrator starts a team and becomes its Group Manager', async () => {
    expect((await call(asParker, 'POST', '/groups', team)).statusCode).toBe(403);
    const id = await startTeam();
    const { group } = (await call(asEllis, 'GET', `/groups/${id}`)).json();
    expect(group).toMatchObject({
      name: 'Front Range Volunteers',
      kind: 'team',
      verifiedClub: false,
      countryCode: 'US',
      memberCount: 1,
      myMembership: { role: 'manager', status: 'active' },
      permissions: { manage: true, administer: false, viewMembers: true },
    });
    // FR-17.8: the directory, searched by name or region.
    const found = (await call(asParker, 'GET', '/groups?q=jefferson')).json().groups;
    expect(found.map((g: { name: string }) => g.name)).toEqual(['Front Range Volunteers']);
    expect((await call(asParker, 'GET', '/groups?q=boulder')).json().groups).toEqual([]);
  });

  it('FR-17.5 FR-17.7 joining: asking when approval is needed, at once when open; leaving', async () => {
    const id = await startTeam();
    const ask = await call(asParker, 'POST', `/groups/${id}/membership`);
    expect(ask.json()).toEqual({ status: 'pending' });
    expect(t.emails.at(-1)).toMatchObject({ to: ellis.email });
    // Pending members don't see the member list.
    expect((await call(asParker, 'GET', `/groups/${id}/members`)).statusCode).toBe(403);
    expect(
      (await call(asEllis, 'POST', `/groups/${id}/members/${parker.id}/approve`)).statusCode,
    ).toBe(200);
    const members = (await call(asParker, 'GET', `/groups/${id}/members`)).json().members;
    expect(members.map((m: { fullName: string }) => m.fullName)).toEqual([
      'Ellis Eventadmin',
      'Parker Operator',
    ]);

    const open = await startTeam(asRowan, { name: 'Open Team', joinPolicy: 'open' });
    expect((await call(asQuinn, 'POST', `/groups/${open}/membership`)).json()).toEqual({
      status: 'active',
    });
    expect((await call(asQuinn, 'DELETE', `/groups/${open}/membership`)).statusCode).toBe(200);
    expect((await call(asQuinn, 'GET', `/groups/${open}`)).json().group.myMembership).toBeNull();
  });

  it('FR-17.5 an invite-only group is hidden from outsiders, and only invited people join', async () => {
    const id = await startTeam(asEllis, { name: 'Quiet Team', joinPolicy: 'invite' });
    const names = async (as: SignedIn, query = '') =>
      (await call(as, 'GET', `/groups${query}`)).json().groups.map((g: { name: string }) => g.name);
    expect(await names(asParker)).toEqual([]);
    expect(await names(asParker, '?q=quiet')).toEqual([]);
    expect((await call(asParker, 'GET', `/groups/${id}`)).statusCode).toBe(404);
    expect((await call(asParker, 'POST', `/groups/${id}/membership`)).statusCode).toBe(404);
    expect(await names(asEllis)).toEqual(['Quiet Team']);
    expect(await names(asAdmin)).toEqual(['Quiet Team']);

    await call(asEllis, 'POST', `/groups/${id}/invitations`, { people: ['N2OPA'] });
    expect(await names(asParker)).toEqual(['Quiet Team']);
    expect((await call(asParker, 'POST', `/groups/${id}/membership`)).json().status).toBe('active');
    // Still hidden from everyone else.
    expect(await names(asQuinn)).toEqual([]);
  });

  it('FR-17.4 FR-17.3 a group always has a Group Manager, who must run events', async () => {
    const id = await startTeam();
    const leave = await call(asEllis, 'DELETE', `/groups/${id}/membership`);
    expect(leave.statusCode).toBe(409);
    await call(asParker, 'POST', `/groups/${id}/membership`);
    await call(asEllis, 'POST', `/groups/${id}/members/${parker.id}/approve`);
    const notEa = await call(asEllis, 'PUT', `/groups/${id}/members/${parker.id}/role`, {
      role: 'manager',
    });
    expect(notEa.json().error.code).toBe('NOT_AN_EVENT_ADMINISTRATOR');
    await call(asRowan, 'POST', `/groups/${id}/membership`);
    await call(asEllis, 'POST', `/groups/${id}/members/${rowan.id}/approve`);
    expect(
      (await call(asEllis, 'PUT', `/groups/${id}/members/${rowan.id}/role`, { role: 'manager' }))
        .statusCode,
    ).toBe(200);
    expect((await call(asEllis, 'DELETE', `/groups/${id}/membership`)).statusCode).toBe(200);
    expect((await call(asRowan, 'GET', `/groups/${id}`)).json().group.permissions.manage).toBe(
      true,
    );
  });

  it('FR-17.6 Group Managers invite members by callsign, who join by accepting', async () => {
    const id = await startTeam();
    const res = await call(asEllis, 'POST', `/groups/${id}/invitations`, { people: ['n2opa'] });
    expect(res.json()).toEqual({ invited: 1, newPeople: 0 });
    expect(t.emails.at(-1)).toMatchObject({ to: parker.email });
    expect((await call(asParker, 'GET', `/groups/${id}`)).json().group.myMembership).toMatchObject({
      status: 'invited',
    });
    expect((await call(asParker, 'POST', `/groups/${id}/membership`)).json().status).toBe('active');
    expect(
      (await call(asEllis, 'POST', `/groups/${id}/invitations`, { people: ['N0NONE'] })).statusCode,
    ).toBe(400);
  });

  it('FR-3.13 Group Managers invite new people by email, who join the group when they accept', async () => {
    const id = await startTeam();
    // Ellis's account is new: the 14-day rule applies to inviting new people too.
    const tooNew = await call(asEllis, 'POST', `/groups/${id}/invitations`, {
      people: ['newcomer@example.org'],
    });
    expect(tooNew.json().error.code).toBe('ACCOUNT_TOO_NEW');
    await t.db
      .update(users)
      .set({ createdAt: new Date(Date.now() - 60 * 86_400_000) })
      .where(eq(users.id, ellis.id));
    t.emails.length = 0;
    const res = await call(asEllis, 'POST', `/groups/${id}/invitations`, {
      people: ['newcomer@example.org', parker.email],
    });
    expect(res.json()).toEqual({ invited: 1, newPeople: 1 });
    const invitation = t.emails.find((e) => e.to === 'newcomer@example.org')!;
    expect(invitation.text).toContain('Front Range Volunteers');
    const accepted = await t.app.inject({
      method: 'POST',
      url: '/api/v1/invitations/accept',
      payload: {
        token: tokenFromEmail(invitation),
        termsVersion: 1,
        password: 'a-good-long-password',
        fullName: 'Nico Newcomer',
        callsign: 'N0NEW',
        mobilePhone: '(555) 010-0199',
        contactSharing: false,
        tshirtSize: 'M',
      },
    });
    expect(accepted.statusCode).toBe(201);
    const members = await t.db
      .select({ status: groupMembers.status })
      .from(groupMembers)
      .where(and(eq(groupMembers.groupId, id), eq(groupMembers.userId, accepted.json().user.id)));
    expect(members).toEqual([{ status: 'active' }]);
  });

  it('FR-17.9 FR-7.8 members see each other’s names, and contact details of those who share with groups', async () => {
    const id = await startTeam(asEllis, { joinPolicy: 'open' });
    await call(asParker, 'POST', `/groups/${id}/membership`);
    await call(asQuinn, 'POST', `/groups/${id}/membership`);
    const members = (await call(asQuinn, 'GET', `/groups/${id}/members`)).json().members;
    const p = members.find((m: { fullName: string }) => m.fullName === 'Parker Operator');
    const e = members.find((m: { fullName: string }) => m.fullName === 'Ellis Eventadmin');
    expect(p).toHaveProperty('email', parker.email);
    expect(e).not.toHaveProperty('email');
  });

  it('FR-17.10 FR-4.19 a group-owned event is run by all its Group Managers and seen only by members', async () => {
    const id = await startTeam(asEllis, { joinPolicy: 'open' });
    await call(asRowan, 'POST', `/groups/${id}/membership`);
    await call(asEllis, 'PUT', `/groups/${id}/members/${rowan.id}/role`, { role: 'manager' });
    const created = await call(asEllis, 'POST', '/events', {
      name: 'Team Field Day',
      eventTypeId: OTHER_EVENT_TYPE,
      startDate: '2027-06-26',
      endDate: '2027-06-26',
      timeZone: 'America/Denver',
      venue: null,
      trackingMethod: null,
      status: 'open',
      visibility: 'group',
      visibleGroupId: id,
      ownerGroupId: id,
    });
    expect(created.statusCode).toBe(201);
    const eventId = created.json().id;
    const asRowanNow = await signIn(t.app, rowan.email);
    const detail = (await call(asRowanNow, 'GET', `/events/${eventId}`)).json().event;
    expect(detail).toMatchObject({
      ownerGroup: { id, name: 'Front Range Volunteers', verifiedClub: false },
      visibleGroup: { id },
      owner: null,
      myRoles: ['owner'],
      permissions: { administer: true },
    });
    // FR-17.11: members see it; others don't; joining and leaving change that at once.
    expect(await eventNames(asQuinn)).toEqual([]);
    expect((await call(asQuinn, 'GET', `/events/${eventId}`)).statusCode).toBe(404);
    await call(asQuinn, 'POST', `/groups/${id}/membership`);
    expect(await eventNames(asQuinn)).toEqual(['Team Field Day']);
    const groupEvents = (await call(asQuinn, 'GET', `/groups/${id}/events`)).json().events;
    expect(groupEvents.map((e: { name: string }) => e.name)).toEqual(['Team Field Day']);
    await call(asQuinn, 'DELETE', `/groups/${id}/membership`);
    expect(await eventNames(asQuinn)).toEqual([]);
  });

  it('FR-4.19 an Event Administrator limits their own event to a group they manage, and no other', async () => {
    const mine = await startTeam(asEllis, { joinPolicy: 'open' });
    const theirs = await startTeam(asRowan, { name: 'Rowan Team' });
    const event = await createEvent(t.db, 'Spring Ride', ellis.id);
    const asEllisNow = await signIn(t.app, ellis.email);
    const details = (visibleGroupId: string) => ({
      name: 'Spring Ride',
      eventTypeId: OTHER_EVENT_TYPE,
      startDate: event.startDate,
      endDate: event.endDate,
      timeZone: event.timeZone,
      venue: null,
      trackingMethod: null,
      status: 'planned',
      visibility: 'group',
      visibleGroupId,
    });
    const refused = await call(asEllisNow, 'PUT', `/events/${event.id}`, details(theirs));
    expect(refused.json().error.fields).toHaveProperty('visibleGroupId');
    expect((await call(asEllisNow, 'PUT', `/events/${event.id}`, details(mine))).statusCode).toBe(
      200,
    );
    expect(await eventNames(asParker)).toEqual([]);
    await call(asParker, 'POST', `/groups/${mine}/membership`);
    expect(await eventNames(asParker)).toEqual(['Spring Ride']);
  });

  it('FR-4.16 FR-17.10 hands an event to a group the owner manages', async () => {
    const id = await startTeam();
    const event = await createEvent(t.db, 'Harvest Ride', ellis.id);
    const asEllisNow = await signIn(t.app, ellis.email);
    const other = await startTeam(asRowan, { name: 'Rowan Team' });
    expect(
      (await call(asEllisNow, 'PUT', `/events/${event.id}/owner-group`, { groupId: other }))
        .statusCode,
    ).toBe(400);
    expect(
      (await call(asEllisNow, 'PUT', `/events/${event.id}/owner-group`, { groupId: id }))
        .statusCode,
    ).toBe(200);
    const [row] = await t.db.select().from(events).where(eq(events.id, event.id));
    expect(row).toMatchObject({ ownerId: null, ownerGroupId: id });
  });

  it('FR-17.14 members who asked are emailed when the group’s event opens for requests', async () => {
    const id = await startTeam(asEllis, { joinPolicy: 'open' });
    await call(asParker, 'POST', `/groups/${id}/membership`);
    await call(asQuinn, 'POST', `/groups/${id}/membership`);
    await call(asParker, 'PUT', `/groups/${id}/membership/notify`, { notifyEvents: true });
    const event = await createEvent(t.db, 'Club Net', null, { ownerGroupId: id });
    await createStation(t.db, event.id);
    t.emails.length = 0;
    const asEllisNow = await signIn(t.app, ellis.email);
    const res = await call(asEllisNow, 'PUT', `/events/${event.id}`, {
      name: 'Club Net',
      eventTypeId: OTHER_EVENT_TYPE,
      startDate: event.startDate,
      endDate: event.endDate,
      timeZone: event.timeZone,
      venue: null,
      trackingMethod: null,
      status: 'open',
    });
    expect(res.statusCode).toBe(200);
    expect(t.emails.map((e) => e.to)).toEqual([parker.email]);
    expect(t.emails[0]!.subject).toContain('Club Net is open for requests');
  });

  it('FR-17.12 Group Managers email every member', async () => {
    const id = await startTeam(asEllis, { joinPolicy: 'open' });
    await call(asParker, 'POST', `/groups/${id}/membership`);
    expect(
      (await call(asParker, 'POST', `/groups/${id}/messages`, { subject: 'x', message: 'y' }))
        .statusCode,
    ).toBe(403);
    const res = await call(asEllis, 'POST', `/groups/${id}/messages`, {
      subject: 'Net tonight',
      message: 'Check in at 7.',
    });
    expect(res.json()).toEqual({ sent: 2 });
    expect(t.emails.at(-1)).toMatchObject({ replyTo: ellis.email });
    expect(t.emails.at(-1)!.text).toContain('Check in at 7.');
  });

  it('FR-17.13 FR-4.22 Administrators suspend and delete groups; limited events become Invite only', async () => {
    const id = await startTeam(asEllis, { joinPolicy: 'open' });
    await call(asAdmin, 'PUT', `/groups/${id}/suspension`, { reason: 'Spam' });
    expect((await call(asParker, 'GET', `/groups/${id}`)).statusCode).toBe(404);
    expect((await call(asEllis, 'GET', `/groups/${id}`)).json().group.suspended).toBe(true);
    await call(asAdmin, 'DELETE', `/groups/${id}/suspension`);

    const owned = await createEvent(t.db, 'Owned', null, { ownerGroupId: id });
    expect((await call(asAdmin, 'DELETE', `/groups/${id}`)).statusCode).toBe(409);
    await t.db.update(events).set({ archivedAt: new Date() }).where(eq(events.id, owned.id));
    const limited = await createEvent(t.db, 'Limited', ellis.id, {
      visibility: 'group',
      visibleGroupId: id,
    });
    t.emails.length = 0;
    expect((await call(asAdmin, 'DELETE', `/groups/${id}`)).statusCode).toBe(200);
    const [row] = await t.db.select().from(events).where(eq(events.id, limited.id));
    expect(row).toMatchObject({ visibility: 'invite', visibleGroupId: null });
    expect(t.emails.map((e) => e.to)).toEqual([ellis.email]);
    const log = await t.db.select().from(auditLog).where(eq(auditLog.entityId, id));
    expect(log.map((l) => l.action)).toEqual(
      expect.arrayContaining(['create', 'suspend', 'unsuspend', 'delete']),
    );
  });
});

describe('verified clubs (FR-17.15–FR-17.21)', () => {
  let t: TestContext;
  let ellis: User;
  let asEllis: SignedIn;
  let asRowan: SignedIn;
  let admin: User;
  let asAdmin: SignedIn;

  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(async () => t.close());
  beforeEach(async () => {
    await resetDatabase();
    t.emails.length = 0;
    ellis = await createUser(t.db, { isEventAdmin: true, fullName: 'Ellis Eventadmin' });
    asEllis = await signIn(t.app, ellis.email);
    asRowan = await signIn(t.app, (await createUser(t.db, { isEventAdmin: true })).email);
    admin = await createUser(t.db, { isAdmin: true, fullName: 'Avery Admin' });
    asAdmin = await signIn(t.app, admin.email);
  });

  const call = (
    as: SignedIn | null,
    method: 'GET' | 'POST' | 'PUT' | 'DELETE',
    url: string,
    payload?: object,
  ) => t.app.inject({ method, url: `/api/v1${url}`, headers: as?.headers ?? {}, payload });
  const application = {
    clubName: 'Ridgeline Amateur Radio Club',
    clubCallsign: 'n0rrc',
    website: 'https://club.example.org',
    countryCode: 'US',
    regionName: 'Colorado',
    county: 'Clear Creek County',
    representativeName: 'Sam Secretary',
    representativeRole: 'Club secretary',
    representativeEmail: 'secretary@club.example.org',
    representativePhone: '(555) 010-0199',
    note: 'We run the Ridgeline 100K.',
  };

  it('FR-17.16 FR-17.21 FR-17.18 FR-17.17 apply, confirm with the representative, approve', async () => {
    const res = await call(asEllis, 'POST', '/club-applications', application);
    expect(res.statusCode).toBe(201);
    const { groupId, id } = res.json();
    // Until approved, it works as a team.
    expect((await call(asEllis, 'GET', `/groups/${groupId}`)).json().group).toMatchObject({
      kind: 'team',
      verifiedClub: false,
      pendingApplication: { id, kind: 'new' },
    });
    expect(t.emails.at(-1)).toMatchObject({ to: admin.email });

    const pending = (await call(asAdmin, 'GET', '/admin/club-applications')).json().applications;
    expect(pending).toEqual([
      expect.objectContaining({
        id,
        clubName: 'Ridgeline Amateur Radio Club',
        clubCallsign: 'N0RRC',
      }),
    ]);
    expect((await call(asEllis, 'GET', '/admin/club-applications')).statusCode).toBe(403);

    // FR-17.18: a confirmation request to an address found independently.
    await call(asAdmin, 'POST', `/admin/club-applications/${id}/confirmation`, {
      email: 'president@club.example.org',
    });
    const link = t.emails.at(-1)!;
    expect(link.to).toBe('president@club.example.org');
    const token = link.text.match(/token=([A-Za-z0-9_-]+)/)![1]!;
    expect((await call(null, 'GET', `/club-confirmations?token=${token}`)).json()).toMatchObject({
      clubName: 'Ridgeline Amateur Radio Club',
      applicant: 'Ellis Eventadmin',
      answered: null,
      open: true,
    });
    await call(null, 'POST', '/club-confirmations', { token, answer: 'confirmed' });
    // Answered once: the link can't flip the answer.
    expect(
      (await call(null, 'POST', '/club-confirmations', { token, answer: 'denied' })).statusCode,
    ).toBe(409);
    const reviewed = (await call(asAdmin, 'GET', `/admin/club-applications/${id}`)).json()
      .application;
    expect(reviewed.confirmation).toMatchObject({ answer: 'confirmed' });

    // FR-17.17: approving needs a record of how it was verified.
    expect(
      (
        await call(asAdmin, 'POST', `/admin/club-applications/${id}/decision`, {
          decision: 'approve',
          verificationMethod: '',
          verificationNotes: '',
        })
      ).statusCode,
    ).toBe(400);
    const approve = await call(asAdmin, 'POST', `/admin/club-applications/${id}/decision`, {
      decision: 'approve',
      verificationMethod: 'Phoned the club president',
      verificationNotes: 'Number from the club website, confirmed by email too.',
    });
    expect(approve.statusCode).toBe(200);
    const [club] = await t.db.select().from(groups).where(eq(groups.id, groupId));
    expect(club).toMatchObject({ kind: 'club', clubCallsign: 'N0RRC', verifiedBy: admin.id });
    expect(t.emails.at(-1)).toMatchObject({ to: ellis.email });
    expect(t.emails.at(-1)!.subject).toContain('is now a verified club');
  });

  it('FR-17.20 a verified club’s name and callsign are protected; renaming needs approval', async () => {
    const { groupId, id } = (await call(asEllis, 'POST', '/club-applications', application)).json();
    await call(asAdmin, 'POST', `/admin/club-applications/${id}/decision`, {
      decision: 'approve',
      verificationMethod: 'Phone',
      verificationNotes: 'Club website',
    });
    // Another team can't take the name or callsign.
    const copy = await call(asRowan, 'POST', '/groups', {
      name: 'ridgeline amateur radio club',
      description: '',
      joinPolicy: 'open',
    });
    expect(copy.json().error.code).toBe('CLUB_NAME_TAKEN');
    const sameCall = await call(asRowan, 'POST', '/club-applications', {
      ...application,
      clubName: 'Another Club',
    });
    expect(sameCall.json().error.fields).toHaveProperty('clubCallsign');

    // The club's own managers can't just rename it.
    const rename = await call(asEllis, 'PUT', `/groups/${groupId}`, {
      name: 'Ridgeline ARC',
      description: '',
      joinPolicy: 'approval',
    });
    expect(rename.json().error.code).toBe('CLUB_RENAME_NEEDS_APPROVAL');
    const change = await call(asEllis, 'POST', `/groups/${groupId}/club-application`, {
      ...application,
      clubName: 'Ridgeline ARC',
    });
    expect(change.statusCode).toBe(201);
    await call(asAdmin, 'POST', `/admin/club-applications/${change.json().id}/decision`, {
      decision: 'approve',
      verificationMethod: 'Email from the president',
      verificationNotes: 'Address on the club website',
    });
    const [club] = await t.db.select().from(groups).where(eq(groups.id, groupId));
    expect(club!.name).toBe('Ridgeline ARC');
  });

  it('FR-17.19 declines with a reason, and removes club status later', async () => {
    const { groupId, id } = (await call(asEllis, 'POST', '/club-applications', application)).json();
    await call(asAdmin, 'POST', `/admin/club-applications/${id}/decision`, {
      decision: 'decline',
      reason: 'The club says it isn’t involved.',
    });
    expect(t.emails.at(-1)!.text).toContain('The club says it isn’t involved.');
    expect((await call(asEllis, 'GET', `/groups/${groupId}`)).json().group.kind).toBe('team');

    const again = (
      await call(asEllis, 'POST', `/groups/${groupId}/club-application`, application)
    ).json().id;
    await call(asAdmin, 'POST', `/admin/club-applications/${again}/decision`, {
      decision: 'approve',
      verificationMethod: 'Phone',
      verificationNotes: 'Club website',
    });
    const removed = await call(asAdmin, 'POST', `/groups/${groupId}/club-status/removal`, {
      reason: 'The club withdrew its support.',
    });
    expect(removed.statusCode).toBe(200);
    const [group] = await t.db.select().from(groups).where(eq(groups.id, groupId));
    expect(group).toMatchObject({ kind: 'team', clubCallsign: null, verifiedAt: null });
    expect(t.emails.at(-1)).toMatchObject({ to: ellis.email });
  });
});
