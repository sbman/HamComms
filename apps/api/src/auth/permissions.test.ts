import type { InvitationRole } from '@hamcomms/shared';
import Fastify from 'fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  createEvent,
  createTestApp,
  createUser,
  giveEventRole,
  resetDatabase,
  signIn,
  testConfig,
  type TestContext,
} from '../../test/helpers.ts';
import { buildApp, devSwitcherEnabled } from '../app.ts';
import { ConfigError, loadConfig } from '../config.ts';
import { closeDb, createDb } from '../db/client.ts';
import { registerAuth } from './auth.hooks.ts';
import { events, groups } from '../db/schema/index.ts';
import {
  can,
  visibleEventsWhere,
  type Actor,
  type ContactAccess,
  type ContactSubject,
} from './permissions.ts';

const EVENT_A = 'event-a';
const EVENT_B = 'event-b';

function actor(overrides: Partial<Actor>): Actor {
  return {
    userId: 'u',
    sessionId: 's',
    csrfToken: 'c',
    email: 'x@example.org',
    fullName: 'X',
    callsign: 'N0CALL',
    kind: 'operator',
    isAdmin: false,
    isEventAdmin: false,
    contactSharing: false,
    themePreference: 'system',
    ownedEventIds: new Set(),
    coordinatorEventIds: new Set(),
    organizerEventIds: new Set(),
    ...overrides,
  };
}

const visible = { suspendedAt: null, status: 'open', visibility: 'public' };
const eventA = { id: EVENT_A, ...visible };
const eventB = { id: EVENT_B, ...visible };
const suspendedA = { ...eventA, suspendedAt: new Date() };
const draftA = { ...eventA, status: 'draft' };
const inviteOnlyA = { ...eventA, visibility: 'invite' };

const ACTORS = {
  /** A system Administrator, who has Event Administrator rights too (FR-1.20) but owns no event. */
  administrator: actor({ isAdmin: true, isEventAdmin: true }),
  /** The Event Administrator who owns event A: "own event" (FR-1.18). */
  ownerOfA: actor({ isEventAdmin: true, ownedEventIds: new Set([EVENT_A]) }),
  /** An Event Administrator who owns event B: event A is "someone else's event". */
  ownerOfB: actor({ isEventAdmin: true, ownedEventIds: new Set([EVENT_B]) }),
  coordinatorOfA: actor({ coordinatorEventIds: new Set([EVENT_A]) }),
  operator: actor({}),
  organizerOfA: actor({ kind: 'organizer', callsign: null, organizerEventIds: new Set([EVENT_A]) }),
};
type Who = keyof typeof ACTORS;

/** TR-5.12: the expected answer for every role, so a rule change is a visible test change. */
describe('permission matrix (TR-5.12)', () => {
  const matrix: [string, (a: Actor) => boolean, Record<Who, boolean>][] = [
    [
      'preview roles (FR-1.13)',
      (a) => can.previewRoles(a),
      {
        administrator: true,
        ownerOfA: false,
        ownerOfB: false,
        coordinatorOfA: false,
        operator: false,
        organizerOfA: false,
      },
    ],
    [
      'manage users (FR-1.19)',
      (a) => can.manageUsers(a),
      {
        administrator: true,
        ownerOfA: false,
        ownerOfB: false,
        coordinatorOfA: false,
        operator: false,
        organizerOfA: false,
      },
    ],
    [
      'view invitations (FR-3.6: the ones they sent)',
      (a) => can.viewInvitations(a),
      {
        administrator: true,
        ownerOfA: true,
        ownerOfB: true,
        coordinatorOfA: true,
        operator: true,
        organizerOfA: false,
      },
    ],
    [
      'create events (FR-1.14, FR-1.20, FR-4.1)',
      (a) => can.createEvents(a),
      {
        administrator: true,
        ownerOfA: true,
        ownerOfB: true,
        coordinatorOfA: false,
        operator: false,
        organizerOfA: false,
      },
    ],
    [
      'view event A',
      (a) => can.viewEvent(a, eventA),
      {
        administrator: true,
        ownerOfA: true,
        ownerOfB: true,
        coordinatorOfA: true,
        operator: true,
        organizerOfA: true,
      },
    ],
    [
      'view event B',
      (a) => can.viewEvent(a, eventB),
      {
        administrator: true,
        ownerOfA: true,
        ownerOfB: true,
        coordinatorOfA: true,
        operator: true,
        organizerOfA: false,
      },
    ],
    [
      'view event A while it is a Draft (FR-4.3)',
      (a) => can.viewEvent(a, draftA),
      {
        administrator: true,
        ownerOfA: true,
        ownerOfB: false,
        coordinatorOfA: true,
        operator: false,
        organizerOfA: false,
      },
    ],
    [
      'view event A when it is Invite only, without an invitation (FR-4.18)',
      (a) => can.viewEvent(a, inviteOnlyA),
      {
        administrator: true,
        ownerOfA: true,
        ownerOfB: false,
        coordinatorOfA: true,
        operator: false,
        organizerOfA: true,
      },
    ],
    [
      'view event A while suspended (FR-4.17)',
      (a) => can.viewEvent(a, suspendedA),
      {
        administrator: true,
        ownerOfA: true,
        ownerOfB: false,
        coordinatorOfA: true,
        operator: false,
        organizerOfA: false,
      },
    ],
    [
      'manage event A (FR-1.6)',
      (a) => can.manageEvent(a, EVENT_A),
      {
        administrator: false,
        ownerOfA: true,
        ownerOfB: false,
        coordinatorOfA: true,
        operator: false,
        organizerOfA: false,
      },
    ],
    [
      'manage event B',
      (a) => can.manageEvent(a, EVENT_B),
      {
        administrator: false,
        ownerOfA: false,
        ownerOfB: true,
        coordinatorOfA: false,
        operator: false,
        organizerOfA: false,
      },
    ],
    [
      'administer event A: cancel, copy, delete, archive, appoint Coordinators (FR-1.18)',
      (a) => can.administerEvent(a, EVENT_A),
      {
        administrator: false,
        ownerOfA: true,
        ownerOfB: false,
        coordinatorOfA: false,
        operator: false,
        organizerOfA: false,
      },
    ],
    [
      'transfer event A (FR-4.16)',
      (a) => can.transferEvent(a, EVENT_A),
      {
        administrator: true,
        ownerOfA: true,
        ownerOfB: false,
        coordinatorOfA: false,
        operator: false,
        organizerOfA: false,
      },
    ],
    [
      'suspend events (FR-4.17)',
      (a) => can.superviseEvents(a),
      {
        administrator: true,
        ownerOfA: false,
        ownerOfB: false,
        coordinatorOfA: false,
        operator: false,
        organizerOfA: false,
      },
    ],
    [
      'link organizers to event A',
      (a) => can.linkOrganizers(a, EVENT_A),
      {
        administrator: false,
        ownerOfA: true,
        ownerOfB: false,
        coordinatorOfA: true,
        operator: false,
        organizerOfA: false,
      },
    ],
    [
      'link organizers to event B',
      (a) => can.linkOrganizers(a, EVENT_B),
      {
        administrator: false,
        ownerOfA: false,
        ownerOfB: true,
        coordinatorOfA: false,
        operator: false,
        organizerOfA: false,
      },
    ],
    [
      'request to work events',
      (a) => can.requestToWork(a),
      {
        administrator: true,
        ownerOfA: true,
        ownerOfB: true,
        coordinatorOfA: true,
        operator: true,
        organizerOfA: false,
      },
    ],
    [
      'view staffing for event A',
      (a) => can.viewStaffing(a, EVENT_A),
      {
        administrator: true,
        ownerOfA: true,
        ownerOfB: false,
        coordinatorOfA: true,
        operator: false,
        organizerOfA: true,
      },
    ],
    [
      'view the event A team (operator not assigned)',
      (a) => can.viewTeam(a, EVENT_A),
      {
        administrator: true,
        ownerOfA: true,
        ownerOfB: false,
        coordinatorOfA: true,
        operator: false,
        organizerOfA: true,
      },
    ],
    [
      'view the event B team',
      (a) => can.viewTeam(a, EVENT_B),
      {
        administrator: true,
        ownerOfA: false,
        ownerOfB: true,
        coordinatorOfA: false,
        operator: false,
        organizerOfA: false,
      },
    ],
    [
      'read after-action reports',
      (a) => can.readReports(a),
      {
        administrator: true,
        ownerOfA: true,
        ownerOfB: true,
        coordinatorOfA: true,
        operator: true,
        organizerOfA: false,
      },
    ],
    [
      'write an event-level report for event A',
      (a) => can.writeEventReport(a, EVENT_A),
      {
        administrator: false,
        ownerOfA: true,
        ownerOfB: false,
        coordinatorOfA: true,
        operator: false,
        organizerOfA: false,
      },
    ],
    [
      'mark attendance for event A',
      (a) => can.markAttendance(a, EVENT_A),
      {
        administrator: false,
        ownerOfA: true,
        ownerOfB: false,
        coordinatorOfA: true,
        operator: false,
        organizerOfA: false,
      },
    ],
    [
      'view someone else’s history',
      (a) => can.viewHistory(a, 'someone-else'),
      {
        administrator: true,
        ownerOfA: false,
        ownerOfB: false,
        coordinatorOfA: false,
        operator: false,
        organizerOfA: false,
      },
    ],
    [
      'add history entries',
      (a) => can.addHistory(a),
      {
        administrator: true,
        ownerOfA: false,
        ownerOfB: false,
        coordinatorOfA: false,
        operator: false,
        organizerOfA: false,
      },
    ],
    [
      'edit anyone’s profile (FR-7.6)',
      (a) => can.manageProfiles(a),
      {
        administrator: true,
        ownerOfA: false,
        ownerOfB: false,
        coordinatorOfA: false,
        operator: false,
        organizerOfA: false,
      },
    ],
    [
      'open the operator directory (FR-7.7)',
      (a) => can.viewOperators(a),
      {
        administrator: true,
        ownerOfA: true,
        ownerOfB: true,
        coordinatorOfA: true,
        operator: false,
        organizerOfA: false,
      },
    ],
    [
      'manage an invitation they sent',
      (a) => can.manageInvitation(a, { invitedBy: a.userId }),
      {
        administrator: true,
        ownerOfA: true,
        ownerOfB: true,
        coordinatorOfA: true,
        operator: true,
        organizerOfA: true,
      },
    ],
    [
      "manage someone else's invitation",
      (a) => can.manageInvitation(a, { invitedBy: 'someone-else' }),
      {
        administrator: true,
        ownerOfA: false,
        ownerOfB: false,
        coordinatorOfA: false,
        operator: false,
        organizerOfA: false,
      },
    ],
  ];

  const inviteCases: [InvitationRole, string[], Record<Who, boolean>][] = [
    [
      'operator',
      [],
      {
        administrator: true,
        ownerOfA: true,
        ownerOfB: true,
        coordinatorOfA: true,
        operator: true,
        organizerOfA: false,
      },
    ],
    [
      'administrator',
      [],
      {
        administrator: true,
        ownerOfA: false,
        ownerOfB: false,
        coordinatorOfA: false,
        operator: false,
        organizerOfA: false,
      },
    ],
    [
      'organizer',
      [EVENT_A],
      {
        administrator: false,
        ownerOfA: true,
        ownerOfB: false,
        coordinatorOfA: true,
        operator: false,
        organizerOfA: false,
      },
    ],
    [
      'organizer',
      [EVENT_B],
      {
        administrator: false,
        ownerOfA: false,
        ownerOfB: true,
        coordinatorOfA: false,
        operator: false,
        organizerOfA: false,
      },
    ],
    [
      'organizer',
      [EVENT_A, EVENT_B],
      {
        administrator: false,
        ownerOfA: false,
        ownerOfB: false,
        coordinatorOfA: false,
        operator: false,
        organizerOfA: false,
      },
    ],
  ];

  for (const [name, check, expected] of matrix) {
    for (const who of Object.keys(ACTORS) as Who[]) {
      it(`${who} ${expected[who] ? 'can' : 'cannot'} ${name}`, () => {
        expect(check(ACTORS[who])).toBe(expected[who]);
      });
    }
  }

  for (const [role, eventIds, expected] of inviteCases) {
    for (const who of Object.keys(ACTORS) as Who[]) {
      it(`${who} ${expected[who] ? 'can' : 'cannot'} invite a ${role} for [${eventIds.join(', ')}]`, () => {
        expect(can.invite(ACTORS[who], role, eventIds)).toBe(expected[who]);
      });
    }
  }
});

describe('event visibility for operators (FR-4.18, FR-4.21, FR-4.22)', () => {
  it('an Invite only event is seen by the operators invited to it, who asked to work it or who are assigned', () => {
    expect(can.viewEvent(actor({ invitedEventIds: [EVENT_A] }), inviteOnlyA)).toBe(true);
    expect(can.viewEvent(actor({ requestedEventIds: [EVENT_A] }), inviteOnlyA)).toBe(true);
    expect(can.viewEvent(actor({ assignedEventIds: [EVENT_A] }), inviteOnlyA)).toBe(true);
    expect(can.viewEvent(actor({ invitedEventIds: [EVENT_B] }), inviteOnlyA)).toBe(false);
  });

  it('an invitation doesn’t show a Draft or suspended event', () => {
    expect(can.viewEvent(actor({ invitedEventIds: [EVENT_A] }), draftA)).toBe(false);
    expect(can.viewEvent(actor({ invitedEventIds: [EVENT_A] }), suspendedA)).toBe(false);
  });
});

describe('groups and Group visibility (FR-17, FR-4.19, TR-5.12)', () => {
  const GROUP = 'group-g';
  const groupEventA = { ...eventA, visibility: 'group', visibleGroupId: GROUP };
  const who = {
    administrator: actor({ isAdmin: true, isEventAdmin: true }),
    managerOfG: actor({ isEventAdmin: true, groupIds: [GROUP], managedGroupIds: [GROUP] }),
    memberOfG: actor({ groupIds: [GROUP] }),
    eventAdmin: actor({ isEventAdmin: true }),
    operator: actor({}),
  };
  type GroupWho = keyof typeof who;
  const rows: [string, (a: Actor) => boolean, Record<GroupWho, boolean>][] = [
    [
      'start groups (FR-17.2)',
      (a) => can.createGroups(a),
      {
        administrator: true,
        managerOfG: true,
        memberOfG: false,
        eventAdmin: true,
        operator: false,
      },
    ],
    [
      'manage group G (FR-17.3)',
      (a) => can.manageGroup(a, GROUP),
      {
        administrator: false,
        managerOfG: true,
        memberOfG: false,
        eventAdmin: false,
        operator: false,
      },
    ],
    [
      'keep group G’s helpers (FR-11.8)',
      (a) => can.manageHelpers(a, GROUP),
      {
        administrator: true,
        managerOfG: true,
        memberOfG: false,
        eventAdmin: false,
        operator: false,
      },
    ],
    [
      'see group G’s helpers (FR-11.9)',
      (a) => can.viewHelpers(a, GROUP),
      {
        administrator: true,
        managerOfG: true,
        memberOfG: true,
        eventAdmin: false,
        operator: false,
      },
    ],
    [
      'suspend and delete groups, verify clubs (FR-17.13, FR-17.17)',
      (a) => can.superviseGroups(a),
      {
        administrator: true,
        managerOfG: false,
        memberOfG: false,
        eventAdmin: false,
        operator: false,
      },
    ],
    [
      'see group G’s members (FR-17.9)',
      (a) => can.viewGroupMembers(a, GROUP),
      {
        administrator: true,
        managerOfG: true,
        memberOfG: true,
        eventAdmin: false,
        operator: false,
      },
    ],
    [
      'see an event limited to group G (FR-4.19)',
      (a) => can.viewEvent(a, groupEventA),
      {
        administrator: true,
        managerOfG: true,
        memberOfG: true,
        eventAdmin: false,
        operator: false,
      },
    ],
  ];
  for (const [name, check, expected] of rows)
    for (const w of Object.keys(who) as GroupWho[])
      it(`${w} ${expected[w] ? 'can' : 'cannot'} ${name}`, () => {
        expect(check(who[w])).toBe(expected[w]);
      });

  it('FR-7.8 members of the same group see those who share with their groups', () => {
    const subject = {
      id: 's',
      contactSharing: false,
      groupContactSharing: true,
      groupIds: [GROUP],
      workingEventIds: [],
      assignedEventIds: [],
      managedEventIds: [],
    };
    expect(can.seeContact(who.memberOfG, subject)).toBe('shared');
    expect(can.seeContact(who.operator, subject)).toBe('none');
    expect(can.seeContact(who.memberOfG, { ...subject, groupContactSharing: false })).toBe('none');
  });
});

describe('one visibility rule in two forms (TR-5.21)', () => {
  let t: TestContext;
  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(async () => t.close());

  it('TR-5.21 visibleEventsWhere lists exactly the events can.viewEvent allows', async () => {
    await resetDatabase();
    const [group] = await t.db.insert(groups).values({ name: 'Ridge Team' }).returning();
    const [other] = await t.db.insert(groups).values({ name: 'Other Team' }).returning();
    const rows: (typeof events.$inferSelect)[] = [];
    for (const status of ['draft', 'open'] as const)
      for (const visibility of ['public', 'invite', 'group'] as const)
        for (const suspended of [false, true])
          for (const visibleGroupId of visibility === 'group' ? [group!.id, other!.id] : [null])
            rows.push(
              await createEvent(t.db, `${status} ${visibility}`, null, {
                status,
                visibility,
                visibleGroupId,
                suspendedAt: suspended ? new Date() : null,
                suspensionReason: suspended ? 'Test' : null,
              }),
            );
    const pick = (i: number) => rows[i]!.id;
    const viewers: Record<string, Actor> = {
      administrator: actor({ isAdmin: true, isEventAdmin: true }),
      operator: actor({}),
      groupMember: actor({ groupIds: [group!.id] }),
      involved: actor({
        invitedEventIds: [pick(8)],
        requestedEventIds: [pick(2)],
        assignedEventIds: [pick(9)],
      }),
      owner: actor({ isEventAdmin: true, ownedEventIds: new Set([pick(0), pick(7)]) }),
      coordinator: actor({ coordinatorEventIds: new Set([pick(1)]) }),
      organizer: actor({
        kind: 'organizer',
        callsign: null,
        organizerEventIds: new Set([pick(0), pick(8), pick(9)]),
      }),
    };
    for (const [name, viewer] of Object.entries(viewers)) {
      const listed = (
        await t.db.select({ id: events.id }).from(events).where(visibleEventsWhere(viewer))
      )
        .map((r) => r.id)
        .sort();
      const allowed = rows
        .filter((e) => can.viewEvent(viewer, e))
        .map((e) => e.id)
        .sort();
      expect({ name, listed }).toEqual({ name, listed: allowed });
    }
  });
});

describe('route access declarations (TR-5.10)', () => {
  it('FR-10.3 operators assigned to an event see its team', () => {
    expect(can.viewTeam(actor({ assignedEventIds: [EVENT_A] }), EVENT_A)).toBe(true);
    expect(can.viewTeam(actor({ assignedEventIds: [EVENT_A] }), EVENT_B)).toBe(false);
  });

  it('refuses to start if an API route does not declare who may call it', async () => {
    const config = testConfig();
    const db = createDb(config.DATABASE_URL);
    const app = Fastify();
    await registerAuth(app, { db });

    expect(() => app.get('/api/v1/undeclared', async () => ({}))).toThrow(
      /must declare config.access/,
    );
    await app.close();
    await closeDb(db);
  });

  it('every registered API route declares its access', async () => {
    const t = await createTestApp();
    const routes = t.app.printRoutes({ commonPrefix: false });
    expect(routes).toContain('/api/v1/');
    await t.close(); // building the app at all proves every route passed the onRoute check
  });
});

describe('event visibility for Event Organizers (FR-4.9)', () => {
  let t: TestContext;
  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(async () => t.close());
  beforeEach(resetDatabase);

  it('Event Organizers see only their linked events; operators see all', async () => {
    const linked = await createEvent(t.db, 'Linked');
    await createEvent(t.db, 'Other');
    const organizer = await createUser(t.db, { kind: 'organizer' });
    await giveEventRole(t.db, organizer.id, linked.id, 'organizer');
    const operator = await createUser(t.db);

    const names = async (email: string) => {
      const { headers } = await signIn(t.app, email);
      const res = await t.app.inject({ method: 'GET', url: '/api/v1/events', headers });
      return res.json().events.map((r: { name: string }) => r.name);
    };

    expect(await names(organizer.email)).toEqual(['Linked']);
    expect((await names(operator.email)).sort()).toEqual(['Linked', 'Other']);
  });
});

describe('development role switcher (TR-12.4–12.7)', () => {
  beforeEach(resetDatabase);

  it('TR-12.7 the server refuses to start with the switcher enabled in production', () => {
    expect(() =>
      loadConfig({
        NODE_ENV: 'production',
        DEV_ROLE_SWITCHER: 'true',
        APP_URL: 'https://hamcomms.example.org',
        DATABASE_URL: 'postgres://a:b@localhost/db',
        SMTP_HOST: 'smtp.example.org',
        SMTP_PORT: '587',
        SMTP_FROM: 'x@example.org',
      }),
    ).toThrow(ConfigError);
  });

  it('TR-12.7 its endpoints do not exist unless enabled in development', async () => {
    for (const env of [
      { NODE_ENV: 'test', DEV_ROLE_SWITCHER: 'true' },
      { NODE_ENV: 'development', DEV_ROLE_SWITCHER: 'false' },
    ]) {
      const t = await createTestApp({ config: env });
      const res = await t.app.inject({ method: 'GET', url: '/api/dev/personas' });
      expect(res.statusCode, JSON.stringify(env)).toBe(404);
      await t.close();
    }
    expect(
      devSwitcherEnabled(testConfig({ NODE_ENV: 'development', DEV_ROLE_SWITCHER: 'true' })),
    ).toBe(true);
  });

  it('TR-12.6 signs in only as seeded test users, through a normal session', async () => {
    const config = testConfig({ NODE_ENV: 'development', DEV_ROLE_SWITCHER: 'true' });
    const db = createDb(config.DATABASE_URL);
    const app = await buildApp({ config, db, sendEmail: async () => {} });
    const seeded = await createUser(db, { email: 'operator1@hamcomms.test' });
    const real = await createUser(db, { email: 'real.person@example.org', isAdmin: true });

    const personas = await app.inject({ method: 'GET', url: '/api/dev/personas' });
    expect(personas.json().personas.map((p: { email: string }) => p.email)).toEqual([
      'operator1@hamcomms.test',
    ]);

    const asReal = await app.inject({
      method: 'POST',
      url: '/api/dev/login-as',
      payload: { userId: real.id },
    });
    expect(asReal.statusCode).toBe(404);

    const asSeeded = await app.inject({
      method: 'POST',
      url: '/api/dev/login-as',
      payload: { userId: seeded.id },
    });
    expect(asSeeded.statusCode).toBe(200);
    const cookie = asSeeded.cookies.map((c) => `${c.name}=${c.value}`).join('; ');

    // Normal permission checks still apply: an operator can't list users.
    const users = await app.inject({ method: 'GET', url: '/api/v1/users', headers: { cookie } });
    expect(users.statusCode).toBe(403);
    await app.close();
    await closeDb(db);
  });
});

/**
 * TR-5.12 / TR-5.11: who sees whose contact details. 'full' = all contact
 * fields; 'shared' = phone and email; 'none' = neither.
 */
describe('contact visibility (FR-7.6, FR-7.7, FR-7.10, FR-10.3, FR-12.2, FR-1.11)', () => {
  const subject = (overrides: Partial<ContactSubject> = {}): ContactSubject => ({
    id: 'subject',
    contactSharing: true,
    workingEventIds: [],
    assignedEventIds: [],
    managedEventIds: [],
    ...overrides,
  });
  const onTeamA = subject({ workingEventIds: [EVENT_A], assignedEventIds: [EVENT_A] });
  const privateOnTeamA = subject({
    workingEventIds: [EVENT_A],
    assignedEventIds: [EVENT_A],
    contactSharing: false,
  });
  const requestedA = subject({ workingEventIds: [EVENT_A] });
  const managerOfA = subject({ managedEventIds: [EVENT_A], contactSharing: false });
  const teammateOnA = actor({ assignedEventIds: [EVENT_A] });

  const cases: [string, Actor, ContactSubject, ContactAccess][] = [
    [
      'anyone sees their own',
      actor({ userId: 'subject' }),
      subject({ contactSharing: false }),
      'full',
    ],
    [
      'Administrators see everyone',
      ACTORS.administrator,
      subject({ contactSharing: false }),
      'full',
    ],
    [
      'Coordinators see operators assigned to their event',
      ACTORS.coordinatorOfA,
      privateOnTeamA,
      'full',
    ],
    [
      'Coordinators see operators who requested their event',
      ACTORS.coordinatorOfA,
      requestedA,
      'full',
    ],
    [
      'Coordinators do not see operators of other events',
      actor({ coordinatorEventIds: new Set([EVENT_B]) }),
      onTeamA,
      'none',
    ],
    ['teammates see opted-in operators on the same event', teammateOnA, onTeamA, 'shared'],
    ['teammates do not see operators who opted out', teammateOnA, privateOnTeamA, 'none'],
    ['operators not on the event see nothing', ACTORS.operator, onTeamA, 'none'],
    [
      'Organizers see opted-in operators assigned to their event',
      ACTORS.organizerOfA,
      onTeamA,
      'shared',
    ],
    ['Organizers do not see operators who opted out', ACTORS.organizerOfA, privateOnTeamA, 'none'],
    [
      "Organizers always see their event's managers (its Event Administrator and Coordinators)",
      ACTORS.organizerOfA,
      managerOfA,
      'full',
    ],
    [
      'Event Administrators see operators who requested or work their events',
      ACTORS.ownerOfA,
      privateOnTeamA,
      'full',
    ],
    [
      'Event Administrators do not see operators of someone else’s event',
      ACTORS.ownerOfB,
      privateOnTeamA,
      'none',
    ],
    [
      'Event Administrators do not see operators who neither requested nor work their events',
      ACTORS.ownerOfA,
      {
        id: 'p',
        contactSharing: true,
        workingEventIds: [],
        assignedEventIds: [],
        managedEventIds: [],
      },
      'none',
    ],
    [
      'requesting an event does not share contact with Organizers',
      ACTORS.organizerOfA,
      requestedA,
      'none',
    ],
  ];

  for (const [name, viewer, who, expected] of cases) {
    it(`${name} (${expected})`, () => {
      expect(can.seeContact(viewer, who)).toBe(expected);
    });
  }
});
