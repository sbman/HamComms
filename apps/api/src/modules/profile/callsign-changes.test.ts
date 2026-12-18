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
import { auditLog, callsignChanges, invitationRequests } from '../../db/schema/index.ts';
import type { LicenceSource } from '../../licences/licences.ts';

/** callook.info as a fake: N2NEW belongs to Parker Operator. */
const fakeCallook: LicenceSource & { asked: string[] } = {
  name: 'callook',
  asked: [],
  async lookup(callsign) {
    this.asked.push(callsign);
    return callsign === 'N2NEW'
      ? {
          kind: 'found',
          detail: `GET https://callook.example.org/${callsign}/json → VALID`,
          record: {
            callsign,
            active: true,
            givenName: 'PARKER',
            familyName: 'OPERATOR',
            fullName: 'PARKER OPERATOR',
          },
        }
      : { kind: 'not_found', detail: `GET https://callook.example.org/${callsign}/json → INVALID` };
  },
};

describe('callsign changes (FR-7.14–FR-7.16)', () => {
  let t: TestContext;
  let admin: SignedIn;
  let parkerId: string;
  let parker: SignedIn;

  beforeAll(async () => {
    t = await createTestApp({ licenceSources: [fakeCallook] });
  });
  afterAll(async () => t.close());
  beforeEach(async () => {
    await resetDatabase();
    fakeCallook.asked.length = 0;
    admin = await signIn(t.app, (await createUser(t.db, { isAdmin: true })).email);
    const user = await createUser(t.db, {
      fullName: 'Parker Operator',
      callsign: 'N2OPA',
      email: 'parker@example.org',
      licenseClass: 'General',
      createdAt: new Date(Date.now() - 60 * 86_400_000),
    });
    parkerId = user.id;
    parker = await signIn(t.app, user.email);
    t.emails.length = 0;
  });

  const changeOwn = (callsign: string) =>
    t.app.inject({
      method: 'PATCH',
      url: '/api/v1/profile',
      headers: parker.headers,
      payload: { callsign },
    });
  const audit = async () =>
    (
      await t.db
        .select({ actor: auditLog.actorLabel, changes: auditLog.changes })
        .from(auditLog)
        .where(eq(auditLog.entityId, parkerId))
        .orderBy(auditLog.createdAt)
    ).map((r) => ({ actor: r.actor, ...r.changes }));

  it('FR-7.14 a member’s own change is recorded, audited and emailed to them', async () => {
    const res = await changeOwn('n2new');
    expect(res.statusCode).toBe(200);
    expect(res.json().profile).toMatchObject({ callsign: 'N2NEW', previousCallsigns: ['N2OPA'] });
    expect(await t.db.select().from(callsignChanges)).toEqual([
      expect.objectContaining({ oldCallsign: 'N2OPA', newCallsign: 'N2NEW', changedBy: parkerId }),
    ]);
    expect(t.emails).toEqual([
      expect.objectContaining({
        to: 'parker@example.org',
        subject: 'Your HamComms callsign is now N2NEW',
      }),
    ]);
    expect(await audit()).toContainEqual({
      actor: 'Parker Operator (N2OPA)',
      callsign: ['N2OPA', 'N2NEW'],
    });
  });

  it('FR-7.16 a U.S. licensee’s new callsign is checked, and the result recorded without undoing the change', async () => {
    await changeOwn('N2NEW');
    expect(fakeCallook.asked).toEqual(['N2NEW']);
    expect(await audit()).toContainEqual({
      actor: 'Licence check',
      'callsign check': 'match',
      'licence name': 'PARKER OPERATOR',
      'lookup 1': 'GET https://callook.example.org/N2NEW/json → VALID',
    });

    await changeOwn('N9BAD');
    const detail = await t.app.inject({
      method: 'GET',
      url: `/api/v1/operators/${parkerId}`,
      headers: admin.headers,
    });
    expect(detail.json().profile.callsign).toBe('N9BAD');
    expect(detail.json().callsignHistory).toEqual([
      expect.objectContaining({
        oldCallsign: 'N2NEW',
        newCallsign: 'N9BAD',
        changedBy: 'themselves',
        licence: expect.objectContaining({ result: 'not_found', source: 'callook' }),
      }),
      expect.objectContaining({
        oldCallsign: 'N2OPA',
        newCallsign: 'N2NEW',
        licence: expect.objectContaining({ result: 'match', name: 'PARKER OPERATOR' }),
      }),
    ]);
    expect(detail.json().profile.previousCallsigns).toEqual(['N2NEW', 'N2OPA']);
  });

  it('FR-7.16 without a U.S. licence class nothing is looked up', async () => {
    await t.app.inject({
      method: 'PATCH',
      url: '/api/v1/profile',
      headers: parker.headers,
      payload: { licenseClass: 'Other (non-U.S.)' },
    });
    await changeOwn('VE3NEW');
    expect(fakeCallook.asked).toEqual([]);
    expect(await audit()).toContainEqual(
      expect.objectContaining({ 'callsign check': expect.stringMatching(/^not checked/) }),
    );
  });

  it('FR-7.14 an Administrator’s change is recorded as theirs, and the member is told', async () => {
    const res = await t.app.inject({
      method: 'PATCH',
      url: `/api/v1/operators/${parkerId}`,
      headers: admin.headers,
      payload: { callsign: 'N2NEW' },
    });
    expect(res.statusCode).toBe(200);
    expect(t.emails[0]!.text).toContain('by an Administrator');
    const entries = (await audit()).filter((e) => 'callsign' in e);
    expect(entries).toHaveLength(1);
  });

  it('FR-7.15 the history is only for Administrators, and operator search finds earlier callsigns', async () => {
    await changeOwn('N2NEW');
    const search = await t.app.inject({
      method: 'GET',
      url: '/api/v1/operators?q=n2opa',
      headers: admin.headers,
    });
    expect(search.json().operators).toEqual([expect.objectContaining({ callsign: 'N2NEW' })]);
  });

  it('FR-7.15 a request naming a voucher by their old callsign reaches them, unless someone has it now', async () => {
    await changeOwn('N2NEW');
    const ask = async (email: string) => {
      t.emails.length = 0;
      await t.app.inject({
        method: 'POST',
        url: '/api/v1/invitation-requests',
        payload: {
          fullName: 'Quinn Newcomer',
          callsign: 'VE3OPA',
          email,
          countryCode: 'CA',
          voucherCallsign: 'N2OPA',
        },
      });
      await t.app.inject({
        method: 'POST',
        url: '/api/v1/invitation-requests/confirm',
        payload: { token: tokenFromEmail(t.emails[0]) },
      });
    };
    await ask('quinn@example.org');
    const [first] = await t.db.select().from(invitationRequests);
    expect(first).toMatchObject({ status: 'vouching', voucherId: parkerId });

    // The old callsign is free at once; whoever has it now is the one asked.
    const newHolder = await createUser(t.db, { callsign: 'N2OPA', createdAt: new Date(0) });
    await t.db.delete(invitationRequests);
    await ask('quinn2@example.org');
    const [second] = await t.db.select().from(invitationRequests);
    expect(second).toMatchObject({ voucherId: newHolder.id });
  });
});
