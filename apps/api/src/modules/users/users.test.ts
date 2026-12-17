import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { events } from '../../db/schema/index.ts';
import {
  createEvent,
  createTestApp,
  createUser,
  resetDatabase,
  signIn,
  type SignedIn,
  type TestContext,
} from '../../../test/helpers.ts';

describe('user management', () => {
  let t: TestContext;
  let admin: SignedIn;
  let adminId: string;

  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(async () => t.close());
  beforeEach(async () => {
    await resetDatabase();
    const adminUser = await createUser(t.db, { isAdmin: true });
    adminId = adminUser.id;
    admin = await signIn(t.app, adminUser.email);
  });

  const patch = (as: SignedIn, id: string, payload: object) =>
    t.app.inject({ method: 'PATCH', url: `/api/v1/users/${id}`, headers: as.headers, payload });

  it('only Administrators can list and change accounts', async () => {
    const operator = await signIn(t.app, (await createUser(t.db)).email);

    expect(
      (await t.app.inject({ method: 'GET', url: '/api/v1/users', headers: operator.headers }))
        .statusCode,
    ).toBe(403);
    expect((await patch(operator, adminId, { active: false })).statusCode).toBe(403);
    expect(
      (await t.app.inject({ method: 'GET', url: '/api/v1/users', headers: admin.headers })).json()
        .users,
    ).toHaveLength(2);
  });

  it('FR-2.4 deactivating an account ends its sessions at once', async () => {
    const user = await createUser(t.db);
    const theirs = await signIn(t.app, user.email);

    const res = await patch(admin, user.id, { active: false });

    expect(res.json().user.active).toBe(false);
    const after = await t.app.inject({
      method: 'GET',
      url: '/api/v1/auth/session',
      headers: theirs.headers,
    });
    expect(after.json().user).toBeNull();
  });

  it('FR-1.3 grants and revokes the Administrator role', async () => {
    const user = await createUser(t.db);

    expect((await patch(admin, user.id, { isAdmin: true })).json().user.isAdmin).toBe(true);
    expect((await patch(admin, user.id, { isAdmin: false })).json().user.isAdmin).toBe(false);
  });

  it('FR-1.20 FR-1.17 without the Administrator role, their events need the Event Administrator role', async () => {
    const both = await createUser(t.db, { isAdmin: true, isEventAdmin: true });
    const onlyAdmin = await createUser(t.db, { isAdmin: true });
    const kept = await createEvent(t.db, 'Kept', both.id);
    const orphaned = await createEvent(t.db, 'Orphaned', onlyAdmin.id);
    await patch(admin, both.id, { isAdmin: false });
    await patch(admin, onlyAdmin.id, { isAdmin: false });
    const owners = await t.db.select({ id: events.id, ownerId: events.ownerId }).from(events);
    expect(owners.find((e) => e.id === kept.id)?.ownerId).toBe(both.id);
    expect(owners.find((e) => e.id === orphaned.id)?.ownerId).toBeNull();
  });

  it('FR-1.4 never removes or deactivates the last active Administrator', async () => {
    const demote = await patch(admin, adminId, { isAdmin: false });
    const deactivate = await patch(admin, adminId, { active: false });

    expect(demote.statusCode).toBe(409);
    expect(deactivate.statusCode).toBe(409);

    const second = await createUser(t.db, { isAdmin: true });
    expect((await patch(admin, second.id, { active: false })).statusCode).toBe(200);
  });

  it('only operator accounts can be Administrators', async () => {
    const organizer = await createUser(t.db, { kind: 'organizer' });

    expect((await patch(admin, organizer.id, { isAdmin: true })).statusCode).toBe(400);
  });
});
