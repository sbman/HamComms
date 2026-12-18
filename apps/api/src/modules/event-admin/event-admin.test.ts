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
  OTHER_EVENT_TYPE,
  type TestContext,
} from '../../../test/helpers.ts';
import { auditLog, events, users, type User } from '../../db/schema/index.ts';

describe('Event Administrators (FR-1.14–FR-1.17)', () => {
  let t: TestContext;
  let admin: SignedIn;

  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(async () => t.close());
  beforeEach(async () => {
    await resetDatabase();
    t.emails.length = 0;
    admin = await signIn(t.app, (await createUser(t.db, { isAdmin: true })).email);
  });

  const call = (
    as: SignedIn,
    method: 'GET' | 'POST' | 'PUT' | 'DELETE',
    url: string,
    payload?: object,
  ) => t.app.inject({ method, url: `/api/v1${url}`, headers: as.headers, payload });
  const session = async (as: SignedIn) => (await call(as, 'GET', '/auth/session')).json().user;
  const newEvent = {
    name: 'Harvest Parade',
    startDate: '2027-10-02',
    endDate: '2027-10-02',
    timeZone: 'America/Denver',
    venue: null,
    trackingMethod: null,
    eventTypeId: OTHER_EVENT_TYPE,
    status: 'planned',
  };

  it('FR-1.14 FR-2.9 an Operator needs two-step sign-in before upgrading', async () => {
    const user = await createUser(t.db);
    const as = await signIn(t.app, user.email);
    const status = (await call(as, 'GET', '/event-admin')).json();
    expect(status).toMatchObject({
      held: false,
      active: false,
      twoStepOn: false,
      acceptedVersion: null,
    });
    expect(status.agreement.version).toBe(1);
    expect(status.agreement.body).toContain('volunteers');

    const res = await call(as, 'POST', '/event-admin', { agreementVersion: 1, accept: true });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('MFA_REQUIRED');
    expect((await call(as, 'POST', '/events', newEvent)).statusCode).toBe(403);
  });

  it('FR-1.14 FR-1.15 FR-16.3 with two-step sign-in, accepting the agreement upgrades at once', async () => {
    const user = await createUser(t.db, { secondFactor: true, fullName: 'Parker Operator' });
    const as = await signIn(t.app, user.email);
    // The box must be ticked, and the version must be the one shown.
    expect((await call(as, 'POST', '/event-admin', { agreementVersion: 1 })).statusCode).toBe(400);
    expect(
      (await call(as, 'POST', '/event-admin', { agreementVersion: 2, accept: true })).statusCode,
    ).toBe(409);

    const res = await call(as, 'POST', '/event-admin', { agreementVersion: 1, accept: true });
    expect(res.statusCode).toBe(200);
    expect(res.json().user).toMatchObject({ isEventAdmin: true, ownedEventIds: [] });
    const created = await call(as, 'POST', '/events', newEvent);
    expect(created.statusCode).toBe(201);
    expect((await session(as)).ownedEventIds).toEqual([created.json().id]);
    expect((await call(as, 'GET', '/event-admin')).json()).toMatchObject({
      held: true,
      active: true,
      acceptedVersion: 1,
      ownedEventCount: 1,
    });

    const audit = await t.db.select().from(auditLog).where(eq(auditLog.actorId, user.id));
    expect(audit.map((a) => `${a.action} ${a.entityType}`)).toEqual(
      expect.arrayContaining(['accept agreement', 'update user', 'create event']),
    );
  });

  it('FR-1.8 Event Organizers can’t become Event Administrators', async () => {
    const org = await createUser(t.db, { kind: 'organizer', secondFactor: true });
    const as = await signIn(t.app, org.email);
    const res = await call(as, 'POST', '/event-admin', { agreementVersion: 1, accept: true });
    expect(res.statusCode).toBe(400);
  });

  it('FR-1.15 FR-1.19 a new agreement version must be accepted before the rights apply again', async () => {
    const owner = await createUser(t.db, { isEventAdmin: true });
    const event = await createEvent(t.db, 'Ridgeline 100K', owner.id);
    const as = await signIn(t.app, owner.email);
    const operator = await signIn(t.app, (await createUser(t.db)).email);
    expect(
      (await call(operator, 'POST', '/admin/agreements', { body: '<p>v2</p>' })).statusCode,
    ).toBe(403);

    const published = await call(admin, 'POST', '/admin/agreements', {
      body: '<p>Version two.</p><script>alert(1)</script>',
    });
    expect(published.statusCode).toBe(201);
    expect(published.json().version).toBe(2);
    const versions = (await call(admin, 'GET', '/admin/agreements')).json().versions;
    expect(versions.map((v: { version: number }) => v.version)).toEqual([2, 1]);
    expect(versions[0].body).toBe('<p>Version two.</p>');
    expect(versions[1].acceptedCount).toBe(1);

    // TR-5.20: until they accept, they act as an Operator.
    expect(await session(as)).toMatchObject({
      isEventAdmin: false,
      agreementNeeded: true,
      ownedEventIds: [],
    });
    expect(
      (await call(as, 'PUT', `/events/${event.id}`, { ...newEvent, name: 'X' })).statusCode,
    ).toBe(403);
    const accept = await call(as, 'POST', '/event-admin', { agreementVersion: 2, accept: true });
    expect(accept.json().user).toMatchObject({ isEventAdmin: true, ownedEventIds: [event.id] });
    expect(accept.json().user.agreementNeeded).toBeUndefined();
  });

  describe('giving up and revoking the role (FR-1.17)', () => {
    let owner: User;
    let asOwner: SignedIn;
    let asCoordinator: SignedIn;
    let eventId: string;

    beforeEach(async () => {
      owner = await createUser(t.db, { isEventAdmin: true, fullName: 'Ellis Eventadmin' });
      asOwner = await signIn(t.app, owner.email);
      eventId = (await createEvent(t.db, 'Ridgeline 100K', owner.id)).id;
      const coordinator = await createUser(t.db);
      await giveEventRole(t.db, coordinator.id, eventId, 'coordinator');
      asCoordinator = await signIn(t.app, coordinator.email);
    });

    const ownerOf = async (id: string) =>
      (await t.db.select({ ownerId: events.ownerId }).from(events).where(eq(events.id, id)))[0]
        ?.ownerId;

    it('an Event Administrator gives up the role; their events become read-only', async () => {
      const res = await call(asOwner, 'DELETE', '/event-admin');
      expect(res.json().user).toMatchObject({ isEventAdmin: false, ownedEventIds: [] });
      expect(await ownerOf(eventId)).toBeNull();
      const detail = (await call(asCoordinator, 'GET', `/events/${eventId}`)).json().event;
      expect(detail.owner).toBeNull();
      expect(detail.permissions.manage).toBe(false);
      const edit = await call(asCoordinator, 'PUT', `/events/${eventId}`, newEvent);
      expect(edit.statusCode).toBe(409);
      expect(edit.json().error.code).toBe('EVENT_NO_OWNER');
      // Without the role, two-step sign-in may now be turned off.
      const [row] = await t.db.select().from(users).where(eq(users.id, owner.id));
      expect(row!.isEventAdmin).toBe(false);
    });

    it('an Administrator revokes the role with a reason, which is emailed', async () => {
      expect(
        (
          await call(asCoordinator, 'POST', `/users/${owner.id}/revoke-event-admin`, {
            reason: 'x',
          })
        ).statusCode,
      ).toBe(403);
      expect(
        (await call(admin, 'POST', `/users/${owner.id}/revoke-event-admin`, { reason: ' ' }))
          .statusCode,
      ).toBe(400);
      const res = await call(admin, 'POST', `/users/${owner.id}/revoke-event-admin`, {
        reason: 'Events listed for advertising, not volunteers.',
      });
      expect(res.statusCode).toBe(200);
      expect(await ownerOf(eventId)).toBeNull();
      expect((await session(asOwner)).isEventAdmin).toBe(false);
      const email = t.emails.at(-1)!;
      expect(email.to).toBe(owner.email);
      expect(email.text).toContain('Events listed for advertising, not volunteers.');
      expect(email.text).toContain('read-only');
      const listed = (await call(admin, 'GET', '/users')).json().users;
      expect(listed.find((u: { id: string }) => u.id === owner.id).isEventAdmin).toBe(false);
      expect(
        (await call(admin, 'POST', `/users/${owner.id}/revoke-event-admin`, { reason: 'again' }))
          .statusCode,
      ).toBe(409);
      // FR-1.17: the removal stands; they can't simply upgrade again.
      expect(listed.find((u: { id: string }) => u.id === owner.id).eventAdminRevoked).toBe(true);
      const accept = { agreementVersion: 1, accept: true };
      const again = await call(asOwner, 'POST', '/event-admin', accept);
      expect(again.json().error.code).toBe('EVENT_ADMIN_REVOKED');
      expect(
        (await call(asOwner, 'DELETE', `/users/${owner.id}/revoke-event-admin`)).statusCode,
      ).toBe(403);
      expect(
        (await call(admin, 'DELETE', `/users/${owner.id}/revoke-event-admin`)).statusCode,
      ).toBe(200);
      const lifted = await call(asOwner, 'POST', '/event-admin', accept);
      expect(lifted.statusCode).toBe(200);
      expect(lifted.json().user.isEventAdmin).toBe(true);
    });
  });
});
