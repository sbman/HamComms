import type { InvitationRole } from '@raceorg/shared';
import Fastify from 'fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  createRace,
  createTestApp,
  createUser,
  giveRaceRole,
  resetDatabase,
  signIn,
  testConfig,
  type TestContext,
} from '../../test/helpers.ts';
import { buildApp, devSwitcherEnabled } from '../app.ts';
import { ConfigError, loadConfig } from '../config.ts';
import { closeDb, createDb } from '../db/client.ts';
import { registerAuth } from './auth.hooks.ts';
import { can, type Actor, type ContactAccess, type ContactSubject } from './permissions.ts';

const RACE_A = 'race-a';
const RACE_B = 'race-b';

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
    contactSharing: false,
    themePreference: 'system',
    coordinatorRaceIds: new Set(),
    organizerRaceIds: new Set(),
    ...overrides,
  };
}

const ACTORS = {
  administrator: actor({ isAdmin: true }),
  coordinatorOfA: actor({ coordinatorRaceIds: new Set([RACE_A]) }),
  operator: actor({}),
  organizerOfA: actor({ kind: 'organizer', callsign: null, organizerRaceIds: new Set([RACE_A]) }),
};
type Who = keyof typeof ACTORS;

/** TR-5.12: the expected answer for every role, so a rule change is a visible test change. */
describe('permission matrix (TR-5.12)', () => {
  const matrix: [string, (a: Actor) => boolean, Record<Who, boolean>][] = [
    [
      'preview roles (FR-1.13)',
      (a) => can.previewRoles(a),
      { administrator: true, coordinatorOfA: false, operator: false, organizerOfA: false },
    ],
    [
      'manage users',
      (a) => can.manageUsers(a),
      { administrator: true, coordinatorOfA: false, operator: false, organizerOfA: false },
    ],
    [
      'view invitations',
      (a) => can.viewInvitations(a),
      { administrator: true, coordinatorOfA: true, operator: false, organizerOfA: false },
    ],
    [
      'view race A',
      (a) => can.viewRace(a, RACE_A),
      { administrator: true, coordinatorOfA: true, operator: true, organizerOfA: true },
    ],
    [
      'view race B',
      (a) => can.viewRace(a, RACE_B),
      { administrator: true, coordinatorOfA: true, operator: true, organizerOfA: false },
    ],
    [
      'manage race A',
      (a) => can.manageRace(a, RACE_A),
      { administrator: true, coordinatorOfA: true, operator: false, organizerOfA: false },
    ],
    [
      'create, cancel, copy and delete races; appoint coordinators',
      (a) => can.administerRaces(a),
      { administrator: true, coordinatorOfA: false, operator: false, organizerOfA: false },
    ],
    [
      'link organizers to race A',
      (a) => can.linkOrganizers(a, RACE_A),
      { administrator: true, coordinatorOfA: true, operator: false, organizerOfA: false },
    ],
    [
      'link organizers to race B',
      (a) => can.linkOrganizers(a, RACE_B),
      { administrator: true, coordinatorOfA: false, operator: false, organizerOfA: false },
    ],
    [
      'request to work races',
      (a) => can.requestToWork(a),
      { administrator: true, coordinatorOfA: true, operator: true, organizerOfA: false },
    ],
    [
      'view staffing for race A',
      (a) => can.viewStaffing(a, RACE_A),
      { administrator: true, coordinatorOfA: true, operator: false, organizerOfA: true },
    ],
    [
      'view the race A team (operator not assigned)',
      (a) => can.viewTeam(a, RACE_A),
      { administrator: true, coordinatorOfA: true, operator: false, organizerOfA: true },
    ],
    [
      'view the race B team',
      (a) => can.viewTeam(a, RACE_B),
      { administrator: true, coordinatorOfA: false, operator: false, organizerOfA: false },
    ],
    [
      'read after-action reports',
      (a) => can.readReports(a),
      { administrator: true, coordinatorOfA: true, operator: true, organizerOfA: false },
    ],
    [
      'write a race-level report for race A',
      (a) => can.writeRaceReport(a, RACE_A),
      { administrator: true, coordinatorOfA: true, operator: false, organizerOfA: false },
    ],
    [
      'mark attendance for race A',
      (a) => can.markAttendance(a, RACE_A),
      { administrator: true, coordinatorOfA: true, operator: false, organizerOfA: false },
    ],
    [
      'view someone else’s history',
      (a) => can.viewHistory(a, 'someone-else'),
      { administrator: true, coordinatorOfA: false, operator: false, organizerOfA: false },
    ],
    [
      'add history entries',
      (a) => can.addHistory(a),
      { administrator: true, coordinatorOfA: false, operator: false, organizerOfA: false },
    ],
    [
      'manage race B',
      (a) => can.manageRace(a, RACE_B),
      { administrator: true, coordinatorOfA: false, operator: false, organizerOfA: false },
    ],
    [
      'manage an invitation they sent',
      (a) => can.manageInvitation(a, { invitedBy: a.userId }),
      { administrator: true, coordinatorOfA: true, operator: true, organizerOfA: true },
    ],
    [
      "manage someone else's invitation",
      (a) => can.manageInvitation(a, { invitedBy: 'someone-else' }),
      { administrator: true, coordinatorOfA: false, operator: false, organizerOfA: false },
    ],
  ];

  const inviteCases: [InvitationRole, string[], Record<Who, boolean>][] = [
    [
      'operator',
      [],
      { administrator: true, coordinatorOfA: false, operator: false, organizerOfA: false },
    ],
    [
      'administrator',
      [],
      { administrator: true, coordinatorOfA: false, operator: false, organizerOfA: false },
    ],
    [
      'organizer',
      [RACE_A],
      { administrator: true, coordinatorOfA: true, operator: false, organizerOfA: false },
    ],
    [
      'organizer',
      [RACE_B],
      { administrator: true, coordinatorOfA: false, operator: false, organizerOfA: false },
    ],
    [
      'organizer',
      [RACE_A, RACE_B],
      { administrator: true, coordinatorOfA: false, operator: false, organizerOfA: false },
    ],
  ];

  for (const [name, check, expected] of matrix) {
    for (const who of Object.keys(ACTORS) as Who[]) {
      it(`${who} ${expected[who] ? 'can' : 'cannot'} ${name}`, () => {
        expect(check(ACTORS[who])).toBe(expected[who]);
      });
    }
  }

  for (const [role, raceIds, expected] of inviteCases) {
    for (const who of Object.keys(ACTORS) as Who[]) {
      it(`${who} ${expected[who] ? 'can' : 'cannot'} invite a ${role} for [${raceIds.join(', ')}]`, () => {
        expect(can.invite(ACTORS[who], role, raceIds)).toBe(expected[who]);
      });
    }
  }
});

describe('route access declarations (TR-5.10)', () => {
  it('FR-10.3 operators assigned to a race see its team', () => {
    expect(can.viewTeam(actor({ assignedRaceIds: [RACE_A] }), RACE_A)).toBe(true);
    expect(can.viewTeam(actor({ assignedRaceIds: [RACE_A] }), RACE_B)).toBe(false);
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

describe('race visibility for Race Organizers (FR-4.9)', () => {
  let t: TestContext;
  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(async () => t.close());
  beforeEach(resetDatabase);

  it('Race Organizers see only their linked races; operators see all', async () => {
    const linked = await createRace(t.db, 'Linked');
    await createRace(t.db, 'Other');
    const organizer = await createUser(t.db, { kind: 'organizer' });
    await giveRaceRole(t.db, organizer.id, linked.id, 'organizer');
    const operator = await createUser(t.db);

    const names = async (email: string) => {
      const { headers } = await signIn(t.app, email);
      const res = await t.app.inject({ method: 'GET', url: '/api/v1/races', headers });
      return res.json().races.map((r: { name: string }) => r.name);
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
        APP_URL: 'https://raceorg.example.org',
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
    const seeded = await createUser(db, { email: 'operator1@raceorg.test' });
    const real = await createUser(db, { email: 'real.person@example.org', isAdmin: true });

    const personas = await app.inject({ method: 'GET', url: '/api/dev/personas' });
    expect(personas.json().personas.map((p: { email: string }) => p.email)).toEqual([
      'operator1@raceorg.test',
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
describe('contact visibility (FR-7.7, FR-7.10, FR-10.3, FR-12.2, FR-1.11)', () => {
  const subject = (overrides: Partial<ContactSubject> = {}): ContactSubject => ({
    id: 'subject',
    contactSharing: true,
    workingRaceIds: [],
    assignedRaceIds: [],
    coordinatorRaceIds: [],
    ...overrides,
  });
  const onTeamA = subject({ workingRaceIds: [RACE_A], assignedRaceIds: [RACE_A] });
  const privateOnTeamA = subject({
    workingRaceIds: [RACE_A],
    assignedRaceIds: [RACE_A],
    contactSharing: false,
  });
  const requestedA = subject({ workingRaceIds: [RACE_A] });
  const coordinatorOfA = subject({ coordinatorRaceIds: [RACE_A], contactSharing: false });
  const teammateOnA = actor({ assignedRaceIds: [RACE_A] });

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
      'Coordinators see operators assigned to their race',
      ACTORS.coordinatorOfA,
      privateOnTeamA,
      'full',
    ],
    [
      'Coordinators see operators who requested their race',
      ACTORS.coordinatorOfA,
      requestedA,
      'full',
    ],
    [
      'Coordinators do not see operators of other races',
      actor({ coordinatorRaceIds: new Set([RACE_B]) }),
      onTeamA,
      'none',
    ],
    ['teammates see opted-in operators on the same race', teammateOnA, onTeamA, 'shared'],
    ['teammates do not see operators who opted out', teammateOnA, privateOnTeamA, 'none'],
    ['operators not on the race see nothing', ACTORS.operator, onTeamA, 'none'],
    [
      'Organizers see opted-in operators assigned to their race',
      ACTORS.organizerOfA,
      onTeamA,
      'shared',
    ],
    ['Organizers do not see operators who opted out', ACTORS.organizerOfA, privateOnTeamA, 'none'],
    [
      "Organizers always see their race's Coordinators",
      ACTORS.organizerOfA,
      coordinatorOfA,
      'full',
    ],
    [
      'requesting a race does not share contact with Organizers',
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
