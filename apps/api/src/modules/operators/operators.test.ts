import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  createTestApp,
  createUser,
  resetDatabase,
  signIn,
  type SignedIn,
  type TestContext,
} from '../../../test/helpers.ts';

describe('operator directory (FR-7.6, FR-8.5)', () => {
  let t: TestContext;
  let admin: SignedIn;
  let categoryIds: Record<string, string>;

  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(async () => t.close());
  beforeEach(async () => {
    await resetDatabase();
    admin = await signIn(
      t.app,
      (await createUser(t.db, { isAdmin: true, callsign: 'N0ADM' })).email,
    );
    const res = await t.app.inject({
      method: 'GET',
      url: '/api/v1/gear-categories',
      headers: admin.headers,
    });
    categoryIds = Object.fromEntries(
      res.json().categories.map((c: { id: string; name: string }) => [c.name, c.id]),
    );
  });

  async function operatorWithGear(callsign: string, categories: string[]) {
    const user = await createUser(t.db, { callsign, fullName: `Op ${callsign}` });
    const as = await signIn(t.app, user.email);
    for (const name of categories) {
      await t.app.inject({
        method: 'POST',
        url: '/api/v1/gear',
        headers: as.headers,
        payload: {
          categoryId: categoryIds[name],
          description: name,
          quantity: 2,
          notes: '',
          bandCodes: [],
          otherBands: '',
          modes: [],
          powerWatts: null,
        },
      });
    }
    return { user, as };
  }

  const directory = (query = '') =>
    t.app.inject({ method: 'GET', url: `/api/v1/operators${query}`, headers: admin.headers });

  it('lists operators with a summary of their gear', async () => {
    await operatorWithGear('N2HF', ['HF radio', 'Battery']);

    const ops = (await directory()).json().operators;
    const op = ops.find((o: { callsign: string }) => o.callsign === 'N2HF');

    expect(op.gear).toEqual([
      expect.objectContaining({ categoryName: 'HF radio', icon: 'base-station-rig', quantity: 2 }),
      expect.objectContaining({ categoryName: 'Battery', quantity: 2 }),
    ]);
  });

  it('FR-8.5 filters by gear category and searches by name, callsign or email', async () => {
    await operatorWithGear('N2HF', ['HF radio']);
    await operatorWithGear('N3VHF', ['VHF/UHF mobile radio']);

    const hf = (await directory(`?categoryId=${categoryIds['HF radio']}`)).json().operators;
    expect(hf.map((o: { callsign: string }) => o.callsign)).toEqual(['N2HF']);

    const search = (await directory('?q=n3v')).json().operators;
    expect(search.map((o: { callsign: string }) => o.callsign)).toEqual(['N3VHF']);
  });

  it('shows and edits anyone’s full profile and gear, including the sign-in email', async () => {
    const { user } = await operatorWithGear('N4ED', ['Antenna']);

    const detail = await t.app.inject({
      method: 'GET',
      url: `/api/v1/operators/${user.id}`,
      headers: admin.headers,
    });
    expect(detail.json().gear).toHaveLength(1);

    const res = await t.app.inject({
      method: 'PATCH',
      url: `/api/v1/operators/${user.id}`,
      headers: admin.headers,
      payload: { email: 'New.Address@Example.org', tshirtSize: 'M' },
    });
    expect(res.json().profile).toMatchObject({ email: 'new.address@example.org', tshirtSize: 'M' });
    await expect(signIn(t.app, 'new.address@example.org')).resolves.toBeDefined();
  });

  it('rejects an email another account already uses', async () => {
    const other = await createUser(t.db);
    const { user } = await operatorWithGear('N5DUP', []);

    const res = await t.app.inject({
      method: 'PATCH',
      url: `/api/v1/operators/${user.id}`,
      headers: admin.headers,
      payload: { email: other.email },
    });

    expect(res.statusCode).toBe(409);
    expect(res.json().error.fields).toHaveProperty('email');
  });

  it('FR-7.10 only Administrators can open the directory or other people’s profiles', async () => {
    const { user, as } = await operatorWithGear('N6NO', []);

    expect(
      (await t.app.inject({ method: 'GET', url: '/api/v1/operators', headers: as.headers }))
        .statusCode,
    ).toBe(403);
    expect(
      (
        await t.app.inject({
          method: 'GET',
          url: `/api/v1/operators/${user.id}`,
          headers: as.headers,
        })
      ).statusCode,
    ).toBe(403);
  });
});
