import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  createTestApp,
  createUser,
  resetDatabase,
  signIn,
  tokenFromEmail,
  type SignedIn,
  type TestContext,
} from '../../../test/helpers.ts';
import { groupMembers, groups, invitations } from '../../db/schema/index.ts';

describe('importing people from CSV (FR-16.2)', () => {
  let t: TestContext;
  let admin: SignedIn;

  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(async () => t.close());
  beforeEach(async () => {
    await resetDatabase();
    admin = await signIn(t.app, (await createUser(t.db, { isAdmin: true })).email);
    t.emails.length = 0;
  });

  const run = (as: SignedIn, body: object) =>
    t.app.inject({
      method: 'POST',
      url: '/api/v1/invitations/import',
      headers: as.headers,
      payload: body,
    });

  it('FR-16.2 previews who is invited and who is skipped, then sends', async () => {
    await createUser(t.db, { email: 'member@example.org', callsign: 'N0MEM' });
    const rows = [
      { fullName: 'Parker Operator', email: 'parker@example.org', callsign: 'n0par' },
      { fullName: 'Already Here', email: 'member@example.org', callsign: '' },
      { fullName: 'Parker Again', email: 'PARKER@example.org', callsign: '' },
      { fullName: '', email: 'not-an-email', callsign: '' },
      { fullName: 'Quinn Operator', email: 'quinn@example.org', callsign: 'N0MEM' },
    ];
    const preview = await run(admin, { rows, send: false });
    expect(preview.statusCode, preview.body).toBe(200);
    expect(preview.json().rows.map((r: { outcome: string }) => r.outcome)).toEqual([
      'invite',
      'member',
      'duplicate',
      'invalid',
      'invite',
    ]);
    expect(preview.json().sent).toBe(0);
    expect(t.emails).toHaveLength(0);

    const sent = await run(admin, { rows, send: true });
    expect(sent.json().sent).toBe(2);
    expect(t.emails.map((e) => e.to).sort()).toEqual(['parker@example.org', 'quinn@example.org']);
    const [parker] = await t.db
      .select()
      .from(invitations)
      .where(eq(invitations.email, 'parker@example.org'));
    expect(parker).toMatchObject({
      role: 'operator',
      approvalMethod: 'admin',
      fullName: 'Parker Operator',
      callsign: 'N0PAR',
    });
    // A callsign a member holds isn't offered.
    const [quinn] = await t.db
      .select()
      .from(invitations)
      .where(eq(invitations.email, 'quinn@example.org'));
    expect(quinn!.callsign).toBeNull();
    // Running it again skips them as already invited.
    const again = await run(admin, { rows: [rows[0]], send: false });
    expect(again.json().rows[0].outcome).toBe('invited');
  });

  it('FR-16.2 FR-3.13 imported people join the chosen group, and see their name and callsign when accepting', async () => {
    const [group] = await t.db.insert(groups).values({ name: 'Ridgeline Team' }).returning();
    await run(admin, {
      rows: [{ fullName: 'Parker Operator', email: 'parker@example.org', callsign: 'N0PAR' }],
      groupId: group!.id,
      send: true,
    });
    const token = tokenFromEmail(t.emails[0]);
    const lookup = await t.app.inject({
      method: 'GET',
      url: `/api/v1/invitations/lookup?token=${token}`,
    });
    expect(lookup.json()).toMatchObject({ fullName: 'Parker Operator', callsign: 'N0PAR' });
    const accepted = await t.app.inject({
      method: 'POST',
      url: '/api/v1/invitations/accept',
      payload: {
        token,
        password: 'a-good-long-password',
        fullName: 'Parker Operator',
        callsign: 'N0PAR',
        mobilePhone: '(555) 010-0101',
        tshirtSize: 'L',
        termsVersion: 1,
      },
    });
    expect(accepted.statusCode, accepted.body).toBe(201);
    const members = await t.db
      .select()
      .from(groupMembers)
      .where(eq(groupMembers.groupId, group!.id));
    expect(members).toHaveLength(1);
  });

  it('FR-16.2 only Administrators import', async () => {
    const member = await signIn(t.app, (await createUser(t.db)).email);
    const res = await run(member, {
      rows: [{ fullName: 'A B', email: 'a@example.org' }],
      send: false,
    });
    expect(res.statusCode).toBe(403);
  });
});
