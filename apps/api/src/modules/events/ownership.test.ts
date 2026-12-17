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
import type { Event, User } from '../../db/schema/index.ts';

describe('event ownership: transfer, suspension, archiving (FR-4.16, FR-4.17, FR-1.18)', () => {
  let t: TestContext;
  let event: Event;
  let owner: User;
  let asOwner: SignedIn;
  let successor: User;
  let asSuccessor: SignedIn;
  let asAdmin: SignedIn;
  let asCoordinator: SignedIn;
  let asOperator: SignedIn;

  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(async () => t.close());
  beforeEach(async () => {
    await resetDatabase();
    t.emails.length = 0;
    owner = await createUser(t.db, { isEventAdmin: true, fullName: 'Ellis Eventadmin' });
    successor = await createUser(t.db, { isEventAdmin: true, fullName: 'Rowan Eventadmin' });
    event = await createEvent(t.db, 'Ridgeline 100K', owner.id);
    const coordinator = await createUser(t.db);
    await giveEventRole(t.db, coordinator.id, event.id, 'coordinator');
    asOwner = await signIn(t.app, owner.email);
    asSuccessor = await signIn(t.app, successor.email);
    asAdmin = await signIn(
      t.app,
      (await createUser(t.db, { isAdmin: true, fullName: 'Avery Admin' })).email,
    );
    asCoordinator = await signIn(t.app, coordinator.email);
    asOperator = await signIn(t.app, (await createUser(t.db)).email);
  });

  const call = (
    as: SignedIn,
    method: 'GET' | 'POST' | 'PUT' | 'DELETE',
    url: string,
    payload?: object,
  ) => t.app.inject({ method, url: `/api/v1${url}`, headers: as.headers, payload });
  const detail = async (as: SignedIn) =>
    (await call(as, 'GET', `/events/${event.id}`)).json().event;
  const names = async (as: SignedIn, query = '') =>
    (await call(as, 'GET', `/events${query}`)).json().events.map((e: { name: string }) => e.name);

  describe('transfers (FR-4.16)', () => {
    it('the owner offers the event; nothing changes until the other Event Administrator accepts', async () => {
      const candidates = (
        await call(asOwner, 'GET', `/events/${event.id}/transfer-candidates`)
      ).json().candidates;
      // Event Administrators, and Administrators, who can run events too (FR-1.20).
      expect(candidates.map((c: { fullName: string }) => c.fullName).sort()).toEqual([
        'Avery Admin',
        'Rowan Eventadmin',
      ]);
      expect(
        (
          await call(asCoordinator, 'PUT', `/events/${event.id}/transfer`, {
            toUserId: successor.id,
          })
        ).statusCode,
      ).toBe(403);

      const offer = await call(asOwner, 'PUT', `/events/${event.id}/transfer`, {
        toUserId: successor.id,
      });
      expect(offer.statusCode).toBe(200);
      expect(t.emails.at(-1)).toMatchObject({ to: successor.email });
      expect((await detail(asOwner)).transfer).toMatchObject({
        toUserId: successor.id,
        toName: 'Rowan Eventadmin',
      });
      expect((await detail(asOwner)).owner.id).toBe(owner.id);
      const offers = (await call(asSuccessor, 'GET', '/events/transfer-offers')).json().offers;
      expect(offers).toEqual([
        expect.objectContaining({
          event: expect.objectContaining({ id: event.id, name: 'Ridgeline 100K' }),
          offeredBy: 'Ellis Eventadmin',
        }),
      ]);
      // Someone else can't accept it.
      expect(
        (await call(asCoordinator, 'POST', `/events/${event.id}/transfer/accept`)).statusCode,
      ).toBe(403);

      expect(
        (await call(asSuccessor, 'POST', `/events/${event.id}/transfer/accept`)).statusCode,
      ).toBe(200);
      expect((await detail(asSuccessor)).owner.id).toBe(successor.id);
      expect((await detail(asSuccessor)).permissions.administer).toBe(true);
      expect((await detail(asOwner)).permissions.manage).toBe(false);
      expect(t.emails.at(-1)).toMatchObject({ to: owner.email });
      expect(t.emails.at(-1)!.subject).toContain('took over');
      const log = (await call(asAdmin, 'GET', '/admin/audit?action=transfer')).json();
      expect(log.entries[0]).toMatchObject({
        label: 'Ridgeline 100K',
        changes: { owner: ['Ellis Eventadmin', 'Rowan Eventadmin'] },
      });
    });

    it('offers go only to Event Administrators, can be withdrawn, and can be declined', async () => {
      const plain = await createUser(t.db);
      const refused = await call(asOwner, 'PUT', `/events/${event.id}/transfer`, {
        toUserId: plain.id,
      });
      expect(refused.statusCode).toBe(400);

      await call(asOwner, 'PUT', `/events/${event.id}/transfer`, { toUserId: successor.id });
      await call(asOwner, 'DELETE', `/events/${event.id}/transfer`);
      expect((await call(asSuccessor, 'GET', '/events/transfer-offers')).json().offers).toEqual([]);
      expect(
        (await call(asSuccessor, 'POST', `/events/${event.id}/transfer/accept`)).statusCode,
      ).toBe(404);

      await call(asOwner, 'PUT', `/events/${event.id}/transfer`, { toUserId: successor.id });
      expect(
        (await call(asSuccessor, 'POST', `/events/${event.id}/transfer/decline`)).statusCode,
      ).toBe(200);
      expect((await detail(asOwner)).owner.id).toBe(owner.id);
      expect(t.emails.at(-1)!.subject).toContain('declined');
    });

    it('FR-1.17 an Administrator transfers an event left without an owner', async () => {
      await call(asOwner, 'DELETE', '/event-admin');
      expect((await detail(asAdmin)).owner).toBeNull();
      const offer = await call(asAdmin, 'PUT', `/events/${event.id}/transfer`, {
        toUserId: successor.id,
      });
      expect(offer.statusCode).toBe(200);
      await call(asSuccessor, 'POST', `/events/${event.id}/transfer/accept`);
      expect((await detail(asCoordinator)).permissions.manage).toBe(true);
      expect((await detail(asCoordinator)).owner.id).toBe(successor.id);
    });
  });

  describe('suspension (FR-4.17)', () => {
    it('hides the event from all but its managers and Administrators, with the reason emailed', async () => {
      expect(
        (await call(asOwner, 'PUT', `/events/${event.id}/suspension`, { reason: 'x' })).statusCode,
      ).toBe(403);
      const res = await call(asAdmin, 'PUT', `/events/${event.id}/suspension`, {
        reason: 'Duplicate of an existing event.',
      });
      expect(res.statusCode).toBe(200);
      expect(t.emails.at(-1)).toMatchObject({ to: owner.email });
      expect(t.emails.at(-1)!.text).toContain('Duplicate of an existing event.');

      expect(await names(asOperator)).toEqual([]);
      expect((await call(asOperator, 'GET', `/events/${event.id}`)).statusCode).toBe(404);
      expect(await names(asCoordinator)).toEqual(['Ridgeline 100K']);
      expect(await detail(asOwner)).toMatchObject({
        suspended: true,
        suspension: { reason: 'Duplicate of an existing event.' },
      });
      expect((await detail(asAdmin)).permissions.suspend).toBe(true);

      expect((await call(asAdmin, 'DELETE', `/events/${event.id}/suspension`)).statusCode).toBe(
        200,
      );
      expect(await names(asOperator)).toEqual(['Ridgeline 100K']);
      expect((await detail(asOwner)).suspension).toBeNull();
      expect(t.emails.at(-1)!.subject).toContain('visible again');
    });
  });

  describe('archiving (FR-1.18, FR-15.1, FR-15.4)', () => {
    it('the owner archives and unarchives their event, and sees it among their archived events', async () => {
      expect(
        (await call(asCoordinator, 'PUT', `/events/${event.id}/archived`, { archived: true }))
          .statusCode,
      ).toBe(403);
      expect(
        (await call(asOwner, 'PUT', `/events/${event.id}/archived`, { archived: true })).statusCode,
      ).toBe(200);
      expect(await names(asOperator)).toEqual([]);
      expect((await call(asCoordinator, 'GET', `/events/${event.id}`)).statusCode).toBe(404);
      expect((await detail(asOwner)).archived).toBe(true);
      expect(await names(asOwner, '?archived=true')).toEqual(['Ridgeline 100K']);
      expect(await names(asSuccessor, '?archived=true')).toEqual([]);
      expect(await names(asAdmin, '?archived=true')).toEqual(['Ridgeline 100K']);
      const edit = await call(asOwner, 'PUT', `/events/${event.id}`, {
        name: 'x',
        startDate: '2027-06-14',
        endDate: '2027-06-14',
        timeZone: 'America/Denver',
        venue: null,
        trackingMethod: null,
        eventTypeId: OTHER_EVENT_TYPE,
        status: 'planned',
      });
      expect(edit.statusCode).toBe(409);

      await call(asOwner, 'PUT', `/events/${event.id}/archived`, { archived: false });
      expect(await names(asOperator)).toEqual(['Ridgeline 100K']);
    });
  });
});
