import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  createEvent,
  createTestApp,
  createUser,
  dbErrorMessage,
  giveEventRole,
  resetDatabase,
  signIn,
  type SignedIn,
  type TestContext,
} from '../../../test/helpers.ts';
import { eventFrequencies, type Event } from '../../db/schema/index.ts';

describe('event frequencies (FR-4.12)', () => {
  let t: TestContext;
  let event: Event;
  let admin: SignedIn;
  let operator: SignedIn;

  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(async () => t.close());
  beforeEach(async () => {
    await resetDatabase();
    const owner = await createUser(t.db, { isEventAdmin: true });
    event = await createEvent(t.db, 'Ridgeline 100K', owner.id);
    // The event's Event Administrator (FR-1.18).
    admin = await signIn(t.app, owner.email);
    operator = await signIn(t.app, (await createUser(t.db)).email);
  });

  const simplex = {
    name: 'Course net',
    priority: 'primary',
    kind: 'simplex',
    mode: 'fm',
    frequency: '146.520',
    offset: null,
    toneMode: 'none',
    ctcss: null,
    dcsCode: null,
    callsign: null,
    notes: 'Check in on arrival.',
  };
  const repeater = {
    ...simplex,
    name: 'County repeater',
    priority: 'backup',
    kind: 'repeater',
    frequency: '147.24',
    offset: '+0.6',
    toneMode: 'tone',
    ctcss: '100.0',
    callsign: 'n0rpt',
    notes: 'Linked to the hospital net.',
  };
  const send = (as: SignedIn, method: 'POST' | 'PUT' | 'DELETE', url: string, payload?: object) =>
    t.app.inject({ method, url: `/api/v1/events/${event.id}${url}`, headers: as.headers, payload });
  const list = async (as: SignedIn) =>
    (
      await t.app.inject({
        method: 'GET',
        url: `/api/v1/events/${event.id}/frequencies`,
        headers: as.headers,
      })
    ).json().frequencies;

  it('FR-4.12 an event manager adds simplex and repeater frequencies; operators see them, primary first', async () => {
    expect((await send(admin, 'POST', '/frequencies', repeater)).statusCode).toBe(201);
    expect((await send(admin, 'POST', '/frequencies', simplex)).statusCode).toBe(201);
    expect(await list(operator)).toEqual([
      expect.objectContaining({
        name: 'Course net',
        priority: 'primary',
        frequencyHz: 146_520_000,
        offsetHz: null,
        notes: 'Check in on arrival.',
      }),
      expect.objectContaining({
        name: 'County repeater',
        priority: 'backup',
        kind: 'repeater',
        frequencyHz: 147_240_000,
        offsetHz: 600_000,
        toneMode: 'tone',
        ctcss: '100.0',
        callsign: 'N0RPT',
      }),
    ]);
  });

  it('FR-4.12 an event can have as many frequencies as needed', async () => {
    for (let i = 0; i < 12; i++)
      await send(admin, 'POST', '/frequencies', { ...simplex, frequency: `146.${400 + i * 15}` });
    expect(await list(operator)).toHaveLength(12);
  });

  it('changes and removes a frequency, clearing settings that no longer apply', async () => {
    const { id } = (await send(admin, 'POST', '/frequencies', repeater)).json();
    const changed = await send(admin, 'PUT', `/frequencies/${id}`, {
      ...repeater,
      kind: 'simplex',
      offset: '+0.6',
      toneMode: 'none',
    });
    expect(changed.statusCode).toBe(200);
    expect((await list(admin))[0]).toMatchObject({ kind: 'simplex', offsetHz: null, ctcss: null });
    expect((await send(admin, 'DELETE', `/frequencies/${id}`)).statusCode).toBe(200);
    expect(await list(admin)).toEqual([]);
  });

  it('rejects incomplete repeater settings', async () => {
    const res = await send(admin, 'POST', '/frequencies', {
      ...repeater,
      offset: null,
      ctcss: null,
    });
    expect(res.statusCode).toBe(400);
    expect(Object.keys(res.json().error.fields).sort()).toEqual(['ctcss', 'offset']);
  });

  it('FR-1.6 the event’s Coordinators manage frequencies; operators and other events’ Coordinators can’t', async () => {
    const coordinator = await createUser(t.db);
    await giveEventRole(t.db, coordinator.id, event.id, 'coordinator');
    const asCoordinator = await signIn(t.app, coordinator.email);
    expect((await send(asCoordinator, 'POST', '/frequencies', simplex)).statusCode).toBe(201);
    expect((await send(operator, 'POST', '/frequencies', simplex)).statusCode).toBe(403);

    const elsewhere = await createUser(t.db);
    await giveEventRole(t.db, elsewhere.id, (await createEvent(t.db, 'Other')).id, 'coordinator');
    expect(
      (await send(await signIn(t.app, elsewhere.email), 'POST', '/frequencies', simplex))
        .statusCode,
    ).toBe(403);
  });

  it('TR-4.5 the database refuses a repeater without an offset', async () => {
    expect(
      await dbErrorMessage(
        t.db.insert(eventFrequencies).values({
          eventId: event.id,
          priority: 'primary',
          kind: 'repeater',
          mode: 'fm',
          frequencyHz: 147_240_000,
        }),
      ),
    ).toMatch(/event_frequencies_offset/);
  });
});
