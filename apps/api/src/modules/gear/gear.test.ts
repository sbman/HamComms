import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  createTestApp,
  createUser,
  resetDatabase,
  signIn,
  type SignedIn,
  type TestContext,
} from '../../../test/helpers.ts';

interface Category {
  id: string;
  name: string;
  icon: string | null;
  isRadio: boolean;
  archived: boolean;
}

describe('gear (FR-8)', () => {
  let t: TestContext;
  let me: SignedIn;
  let admin: SignedIn;
  let categories: Category[];

  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(async () => t.close());
  beforeEach(async () => {
    await resetDatabase();
    me = await signIn(t.app, (await createUser(t.db)).email);
    admin = await signIn(t.app, (await createUser(t.db, { isAdmin: true })).email);
    const res = await t.app.inject({
      method: 'GET',
      url: '/api/v1/gear-categories',
      headers: me.headers,
    });
    categories = res.json().categories;
  });

  const category = (name: string) => categories.find((c) => c.name === name)!;
  const item = (overrides: object = {}) => ({
    categoryId: category('VHF/UHF mobile radio').id,
    description: 'Dual-band mobile',
    quantity: 1,
    notes: '',
    bandCodes: ['2m', '70cm'],
    otherBands: '220 MHz',
    modes: ['voice', 'aprs'],
    powerWatts: 50,
    ...overrides,
  });
  const add = (as: SignedIn, payload: object) =>
    t.app.inject({ method: 'POST', url: '/api/v1/gear', headers: as.headers, payload });
  const list = (as: SignedIn) =>
    t.app.inject({ method: 'GET', url: '/api/v1/gear', headers: as.headers });

  it('FR-8.2 starts with the default categories, each with an icon', () => {
    expect(categories.map((c) => c.name)).toContain('Handheld radio');
    expect(category('Handheld radio').icon).toBe('handy-talkie');
    expect(category('Other').icon).toBeNull();
    expect(category('GMRS repeater')).toMatchObject({ icon: 'gmrs-repeater', isRadio: true });
    expect(category('First aid kit')).toMatchObject({ icon: 'first-aid-kit', isRadio: false });
  });

  it('FR-8.3 marks radio categories, which carry bands, modes and power', () => {
    const radios = categories.filter((c) => c.isRadio).map((c) => c.name);
    expect(radios.sort()).toEqual(
      ['GMRS repeater', 'HF radio', 'Handheld radio', 'VHF/UHF mobile radio'].sort(),
    );
  });

  it('FR-8.3 drops radio details from gear that is not a radio; the description is optional', async () => {
    const res = await add(
      me,
      item({ categoryId: category('First aid kit').id, description: '  ' }),
    );
    expect(res.statusCode).toBe(201);

    const [saved] = (await list(me)).json().items;
    expect(saved).toMatchObject({
      categoryName: 'First aid kit',
      description: null,
      isRadio: false,
      bandCodes: [],
      otherBands: null,
      modes: [],
      powerWatts: null,
    });
  });

  it('rejects band codes that are not in the list', async () => {
    const res = await add(me, item({ bandCodes: ['2m', '11m'] }));
    expect(res.statusCode).toBe(400);
  });

  it('FR-8.1 FR-8.3 FR-8.4 operators add, change and remove their own gear', async () => {
    const created = await add(me, item());
    expect(created.statusCode).toBe(201);
    const id = created.json().id;

    const [listed] = (await list(me)).json().items;
    expect(listed).toMatchObject({
      categoryName: 'VHF/UHF mobile radio',
      icon: 'mobile-rig',
      isRadio: true,
      description: 'Dual-band mobile',
      notes: null,
      bandCodes: ['2m', '70cm'],
      otherBands: '220 MHz',
      modes: ['voice', 'aprs'],
      powerWatts: 50,
    });

    const changed = await t.app.inject({
      method: 'PUT',
      url: `/api/v1/gear/${id}`,
      headers: me.headers,
      payload: item({ quantity: 2, powerWatts: null }),
    });
    expect(changed.statusCode).toBe(200);
    expect((await list(me)).json().items[0]).toMatchObject({ quantity: 2, powerWatts: null });

    await t.app.inject({ method: 'DELETE', url: `/api/v1/gear/${id}`, headers: me.headers });
    expect((await list(me)).json().items).toEqual([]);
  });

  it("can't see or change someone else's gear", async () => {
    const id = (await add(admin, item())).json().id;

    expect((await list(me)).json().items).toEqual([]);
    const put = await t.app.inject({
      method: 'PUT',
      url: `/api/v1/gear/${id}`,
      headers: me.headers,
      payload: item(),
    });
    const del = await t.app.inject({
      method: 'DELETE',
      url: `/api/v1/gear/${id}`,
      headers: me.headers,
    });
    expect(put.statusCode).toBe(404);
    expect(del.statusCode).toBe(404);
  });

  it('validates quantity and category', async () => {
    const res = await add(
      me,
      item({ quantity: 0, categoryId: '01a00000-0000-7000-8000-000000000000' }),
    );
    expect(res.statusCode).toBe(400);
    expect(res.json().error.fields).toHaveProperty('quantity');

    const unknownCategory = await add(
      me,
      item({ categoryId: '01a00000-0000-7000-8000-000000000000' }),
    );
    expect(unknownCategory.json().error.fields).toHaveProperty('categoryId');
  });

  describe('category management (FR-8.6)', () => {
    const patch = (as: SignedIn, id: string, payload: object) =>
      t.app.inject({
        method: 'PATCH',
        url: `/api/v1/gear-categories/${id}`,
        headers: as.headers,
        payload,
      });

    it('only Administrators manage categories', async () => {
      const res = await t.app.inject({
        method: 'POST',
        url: '/api/v1/gear-categories',
        headers: me.headers,
        payload: { name: 'Drones', icon: null, isRadio: false },
      });
      expect(res.statusCode).toBe(403);
    });

    it('adds, renames and re-icons categories; names are unique', async () => {
      const created = await t.app.inject({
        method: 'POST',
        url: '/api/v1/gear-categories',
        headers: admin.headers,
        payload: { name: 'Weather station', icon: null, isRadio: false },
      });
      expect(created.statusCode).toBe(201);

      const duplicate = await patch(admin, created.json().id, { name: 'antenna' });
      expect(duplicate.statusCode).toBe(409);

      await patch(admin, created.json().id, {
        name: 'Weather kit',
        icon: 'solar-panel',
        isRadio: true,
      });
      const all = (
        await t.app.inject({
          method: 'GET',
          url: '/api/v1/gear-categories',
          headers: admin.headers,
        })
      ).json().categories;
      expect(all.at(-1)).toMatchObject({ name: 'Weather kit', icon: 'solar-panel', isRadio: true });
    });

    it('retired categories stay on existing items but cannot be chosen for new ones', async () => {
      const chair = category('Chair');
      const id = (
        await add(
          me,
          item({
            categoryId: chair.id,
            description: 'Camp chair',
            bandCodes: [],
            otherBands: '',
            modes: [],
            powerWatts: null,
          }),
        )
      ).json().id;

      await patch(admin, chair.id, { archived: true });

      expect((await add(me, item({ categoryId: chair.id }))).statusCode).toBe(400);
      const edit = await t.app.inject({
        method: 'PUT',
        url: `/api/v1/gear/${id}`,
        headers: me.headers,
        payload: item({
          categoryId: chair.id,
          description: 'Camp chair (green)',
          bandCodes: [],
          otherBands: '',
          modes: [],
          powerWatts: null,
        }),
      });
      expect(edit.statusCode).toBe(200);
      const visible = (
        await t.app.inject({ method: 'GET', url: '/api/v1/gear-categories', headers: me.headers })
      ).json().categories;
      expect(visible.map((c: Category) => c.name)).not.toContain('Chair');
      const all = (
        await t.app.inject({
          method: 'GET',
          url: '/api/v1/gear-categories?all=true',
          headers: admin.headers,
        })
      ).json().categories;
      expect(all.find((c: Category) => c.name === 'Chair').archived).toBe(true);
    });

    it('reorders categories', async () => {
      const reversed = [...categories].reverse().map((c) => c.id);

      const res = await t.app.inject({
        method: 'POST',
        url: '/api/v1/gear-categories/order',
        headers: admin.headers,
        payload: { ids: reversed },
      });

      expect(res.statusCode).toBe(200);
      const after = (
        await t.app.inject({
          method: 'GET',
          url: '/api/v1/gear-categories',
          headers: admin.headers,
        })
      ).json().categories;
      expect(after.map((c: Category) => c.id)).toEqual(reversed);
    });
  });
});
