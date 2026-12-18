import { desc, eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  createTestApp,
  createUser,
  resetDatabase,
  signIn,
  testConfig,
  tokenFromEmail,
  type SignedIn,
  type TestContext,
} from '../../../test/helpers.ts';
import { auditLog, invitationRequests, invitations, users } from '../../db/schema/index.ts';
import type { LicenceAnswer, LicenceSource } from '../../licences/licences.ts';
import { updateSettings } from '../settings/settings.repository.ts';
import { maintainRequests } from './requests.service.ts';

/** A licence source answering from a table, or not at all. */
function fakeSource(
  name: 'callook' | 'fcc',
  licences: Record<string, string> | 'down',
): LicenceSource & { asked: string[] } {
  const asked: string[] = [];
  return {
    name,
    asked,
    async lookup(callsign): Promise<LicenceAnswer> {
      asked.push(callsign);
      if (licences === 'down') return { kind: 'unavailable', why: 'down' };
      const fullName = licences[callsign];
      if (!fullName) return { kind: 'not_found' };
      const words = fullName.split(' ');
      return {
        kind: 'found',
        record: {
          callsign,
          active: true,
          givenName: words[0]!,
          familyName: words.at(-1)!,
          fullName,
        },
      };
    },
  };
}

const LONG_AGO = new Date(Date.now() - 60 * 86_400_000);

describe('invitation requests (FR-18)', () => {
  const live = fakeSource('callook', { N2OPA: 'PARKER Q OPERATOR' });
  const sources: LicenceSource[] = [live];
  let t: TestContext;
  let admin: SignedIn;

  beforeAll(async () => {
    t = await createTestApp({
      licenceSources: [
        { name: 'callook', lookup: (c) => sources[0]!.lookup(c) },
        { name: 'fcc', lookup: (c) => (sources[1] ?? fakeSource('fcc', 'down')).lookup(c) },
      ],
    });
  });
  afterAll(async () => t.close());
  beforeEach(async () => {
    await resetDatabase();
    live.asked.length = 0;
    sources.splice(0, sources.length, live);
    const adminUser = await createUser(t.db, {
      isAdmin: true,
      fullName: 'Avery Admin',
      email: 'admin@example.org',
    });
    admin = await signIn(t.app, adminUser.email);
    t.emails.length = 0;
  });

  const ask = (payload: object) =>
    t.app.inject({
      method: 'POST',
      url: '/api/v1/invitation-requests',
      payload: {
        fullName: 'Parker Operator',
        callsign: 'n2opa',
        email: 'parker@example.org',
        countryCode: 'US',
        ...payload,
      },
    });
  const confirm = (token: string) =>
    t.app.inject({
      method: 'POST',
      url: '/api/v1/invitation-requests/confirm',
      payload: { token },
    });
  /** The changes recorded in the audit log for a request, oldest first. */
  const auditOf = async (id: string) =>
    (
      await t.db
        .select({ changes: auditLog.changes })
        .from(auditLog)
        .where(eq(auditLog.entityId, id))
        .orderBy(auditLog.createdAt)
    ).map((r) => r.changes);
  const request = async () => {
    const [row] = await t.db
      .select()
      .from(invitationRequests)
      .orderBy(desc(invitationRequests.createdAt))
      .limit(1);
    return row!;
  };
  /** Asks, confirms from the email, and returns the emails sent after confirming. */
  async function askAndConfirm(payload: object = {}) {
    expect((await ask(payload)).statusCode).toBe(202);
    const token = tokenFromEmail(t.emails.at(-1));
    t.emails.length = 0;
    expect((await confirm(token)).statusCode).toBe(200);
    return t.emails;
  }

  it('FR-18.2 a request waits, unchecked, until its address is confirmed', async () => {
    const res = await ask({});
    expect(res.statusCode).toBe(202);
    expect(t.emails[0]).toMatchObject({
      to: 'parker@example.org',
      subject: 'Confirm your request to join HamComms',
    });
    expect((await request()).status).toBe('unconfirmed');
    expect(live.asked).toEqual([]); // nothing is checked until the address is confirmed
  });

  it('FR-18.4 licence match: the invitation records how it was approved, and so does the account', async () => {
    const sent = await askAndConfirm();
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ to: 'parker@example.org' });
    expect(sent[0]!.subject).toContain('invited');
    expect(await request()).toMatchObject({
      status: 'approved',
      approvalMethod: 'licence',
      licenceSource: 'callook',
      licenceResult: 'match',
    });
    const [invitation] = await t.db.select().from(invitations);
    expect(invitation).toMatchObject({ approvalMethod: 'licence', approvedBy: null });

    const accepted = await t.app.inject({
      method: 'POST',
      url: '/api/v1/invitations/accept',
      payload: {
        token: tokenFromEmail(sent[0]),
        termsVersion: 1,
        password: 'a-good-long-password',
        fullName: 'Parker Operator',
        callsign: 'N2OPA',
        mobilePhone: '(555) 010-0101',
        contactSharing: false,
        tshirtSize: 'L',
      },
    });
    expect(accepted.statusCode).toBe(201);
    const [user] = await t.db.select().from(users).where(eq(users.callsign, 'N2OPA'));
    expect(user).toMatchObject({ approvalMethod: 'licence' });
  });

  it('FR-18.4 a name that doesn’t match goes to review, and Administrators are emailed', async () => {
    const sent = await askAndConfirm({ fullName: 'Pat Volunteer' });
    expect(await request()).toMatchObject({ status: 'review', licenceResult: 'name_mismatch' });
    expect(sent).toEqual([
      expect.objectContaining({
        to: 'admin@example.org',
        subject: 'Request to join: Pat Volunteer (N2OPA)',
      }),
    ]);
  });

  it('FR-18.5 TR-13.4 the FCC copy answers when callook.info can’t, and neither answering means review', async () => {
    sources.splice(
      0,
      sources.length,
      fakeSource('callook', 'down'),
      fakeSource('fcc', { N2OPA: 'PARKER OPERATOR' }),
    );
    await askAndConfirm();
    expect(await request()).toMatchObject({ status: 'approved', licenceSource: 'fcc' });
    // FR-16.3: the audit log says what each source was asked and answered.
    const audit = await auditOf((await request()).id);
    expect(audit).toContainEqual({
      'licence check': 'match',
      'licence name': 'PARKER OPERATOR',
      'lookup 1': 'callook → down',
      'lookup 2': 'fcc → found',
    });

    await resetDatabase();
    await createUser(t.db, { isAdmin: true, email: 'admin@example.org' });
    sources.splice(0, sources.length, fakeSource('callook', 'down'));
    await askAndConfirm();
    expect(await request()).toMatchObject({ status: 'review', licenceResult: 'unavailable' });
  });

  it('TR-13.5 requests from outside the U.S. aren’t looked up, and the check can be turned off', async () => {
    await askAndConfirm({ countryCode: 'CA', callsign: 'VE3OPA' });
    expect(live.asked).not.toContain('VE3OPA');
    expect(await request()).toMatchObject({ status: 'review', licenceResult: 'not_checked' });

    await resetDatabase();
    await createUser(t.db, { isAdmin: true, email: 'admin@example.org' });
    await updateSettings(t.db, { licenceCheckEnabled: false });
    await askAndConfirm();
    expect(await request()).toMatchObject({ status: 'review', licenceResult: 'not_checked' });
  });

  it('FR-18.6 a named member vouches, and the invitation is sent', async () => {
    const voucher = await createUser(t.db, {
      callsign: 'N0VCH',
      email: 'voucher@example.org',
      createdAt: LONG_AGO,
    });
    const sent = await askAndConfirm({
      countryCode: 'CA',
      callsign: 'VE3OPA',
      voucherCallsign: 'n0vch',
    });
    expect(sent).toEqual([
      expect.objectContaining({
        to: 'voucher@example.org',
        subject: 'Can you vouch for Parker Operator (VE3OPA)?',
      }),
    ]);
    const asVoucher = await signIn(t.app, voucher.email);
    const list = await t.app.inject({
      method: 'GET',
      url: '/api/v1/vouch-requests',
      headers: asVoucher.headers,
    });
    expect(list.json().requests).toEqual([
      expect.objectContaining({ fullName: 'Parker Operator', callsign: 'VE3OPA' }),
    ]);
    // Nobody else can answer it.
    const other = await signIn(t.app, (await createUser(t.db)).email);
    const id = list.json().requests[0].id;
    const sneaky = await t.app.inject({
      method: 'POST',
      url: `/api/v1/vouch-requests/${id}`,
      headers: other.headers,
      payload: { vouch: true },
    });
    expect(sneaky.statusCode).toBe(404);

    t.emails.length = 0;
    const res = await t.app.inject({
      method: 'POST',
      url: `/api/v1/vouch-requests/${id}`,
      headers: asVoucher.headers,
      payload: { vouch: true },
    });
    expect(res.statusCode).toBe(200);
    expect(await request()).toMatchObject({
      status: 'approved',
      approvalMethod: 'voucher',
      voucherAnswer: 'vouched',
    });
    expect(t.emails[0]).toMatchObject({ to: 'parker@example.org' });
    const [invitation] = await t.db.select().from(invitations);
    expect(invitation).toMatchObject({ approvalMethod: 'voucher', approvedBy: voucher.id });
  });

  it('FR-18.6 a declining voucher, a voucher who doesn’t answer in time, or one too new, sends it to review', async () => {
    const voucher = await createUser(t.db, { callsign: 'N0VCH', createdAt: LONG_AGO });
    await askAndConfirm({ countryCode: 'CA', callsign: 'VE3OPA', voucherCallsign: 'N0VCH' });
    const asVoucher = await signIn(t.app, voucher.email);
    const { id } = await request();
    await t.app.inject({
      method: 'POST',
      url: `/api/v1/vouch-requests/${id}`,
      headers: asVoucher.headers,
      payload: { vouch: false },
    });
    expect(await request()).toMatchObject({ status: 'review', voucherAnswer: 'declined' });

    await t.db.delete(invitationRequests);
    await askAndConfirm({
      countryCode: 'CA',
      callsign: 'VE3OPA',
      voucherCallsign: 'N0VCH',
      email: 'p2@example.org',
    });
    await t.db.update(invitationRequests).set({ voucherAskedAt: LONG_AGO });
    await maintainRequests({
      db: t.db,
      config: testConfig(),
      sendEmail: async () => {},
      licenceSources: [],
    });
    expect(await request()).toMatchObject({ status: 'review', voucherAnswer: 'no_answer' });

    await t.db.delete(invitationRequests);
    await createUser(t.db, { callsign: 'N0NEW', email: 'new@example.org' });
    const sent = await askAndConfirm({
      countryCode: 'CA',
      callsign: 'VE3OPA',
      voucherCallsign: 'N0NEW',
      email: 'p3@example.org',
    });
    expect(await request()).toMatchObject({ status: 'review', voucherAnswer: 'too_new' });
    expect(await auditOf((await request()).id)).toEqual(
      expect.arrayContaining([
        { 'licence check': 'not checked: licensed in CA, not the U.S.' },
        { voucher: expect.stringMatching(/N0NEW\): account under 14 days old/) },
        { 'sent to review': 'the voucher’s account is too new' },
      ]),
    );
    expect(sent.map((e) => e.to)).toContain('new@example.org');
  });

  it('FR-18.7 FR-18.8 an Administrator approves or declines with a reason; declined requesters wait to ask again', async () => {
    await askAndConfirm({ countryCode: 'CA', callsign: 'VE3OPA' });
    const queue = await t.app.inject({
      method: 'GET',
      url: '/api/v1/admin/invitation-requests',
      headers: admin.headers,
    });
    expect(queue.json().requests).toEqual([
      expect.objectContaining({ callsign: 'VE3OPA', status: 'review', callsignTaken: false }),
    ]);
    const { id } = await request();
    t.emails.length = 0;
    const declined = await t.app.inject({
      method: 'POST',
      url: `/api/v1/admin/invitation-requests/${id}/decision`,
      headers: admin.headers,
      payload: { decision: 'decline', reason: 'We couldn’t confirm who you are.' },
    });
    expect(declined.statusCode).toBe(200);
    expect(t.emails[0]).toMatchObject({
      to: 'parker@example.org',
      subject: 'Your request to join HamComms',
    });
    expect(t.emails[0]!.text).toContain('We couldn’t confirm who you are.');

    t.emails.length = 0;
    await ask({ countryCode: 'CA', callsign: 'VE3OPA' });
    expect(t.emails[0]!.subject).toBe('You can ask to join HamComms again later');

    // Approving.
    await t.db.delete(invitationRequests);
    await askAndConfirm({ countryCode: 'CA', callsign: 'VE3OPA' });
    const second = await request();
    t.emails.length = 0;
    const approved = await t.app.inject({
      method: 'POST',
      url: `/api/v1/admin/invitation-requests/${second.id}/decision`,
      headers: admin.headers,
      payload: { decision: 'approve' },
    });
    expect(approved.statusCode).toBe(200);
    expect(await request()).toMatchObject({ status: 'approved', approvalMethod: 'admin' });
    expect(t.emails[0]).toMatchObject({ to: 'parker@example.org' });
  });

  it('FR-18.7 approving someone who was invited meanwhile sends that invitation again', async () => {
    await askAndConfirm({ countryCode: 'CA', callsign: 'VE3OPA' });
    await t.app.inject({
      method: 'POST',
      url: '/api/v1/invitations',
      headers: admin.headers,
      payload: { emails: ['parker@example.org'], role: 'operator' },
    });
    t.emails.length = 0;
    const res = await t.app.inject({
      method: 'POST',
      url: `/api/v1/admin/invitation-requests/${(await request()).id}/decision`,
      headers: admin.headers,
      payload: { decision: 'approve' },
    });
    expect(res.statusCode).toBe(200);
    expect(await t.db.select().from(invitations)).toHaveLength(1);
    expect(t.emails[0]).toMatchObject({ to: 'parker@example.org' });
    expect(await request()).toMatchObject({ status: 'approved' });
  });

  it('FR-18.7 a callsign a member already has is never approved automatically', async () => {
    await createUser(t.db, { callsign: 'N2OPA' });
    await askAndConfirm();
    expect(live.asked).not.toContain('N2OPA');
    const { id } = await request();
    expect((await request()).status).toBe('review');
    const res = await t.app.inject({
      method: 'POST',
      url: `/api/v1/admin/invitation-requests/${id}/decision`,
      headers: admin.headers,
      payload: { decision: 'approve' },
    });
    expect(res.json().error.code).toBe('CALLSIGN_TAKEN');
  });

  it('FR-18.3 NFR-2.9 the answer is the same for members, open invitations and pending requests', async () => {
    await createUser(t.db, { email: 'member@example.org' });
    const res = await ask({ email: 'member@example.org' });
    expect(res.statusCode).toBe(202);
    expect(t.emails[0]).toMatchObject({
      to: 'member@example.org',
      subject: 'You already have a HamComms account',
    });

    await askAndConfirm({ countryCode: 'CA', callsign: 'VE3OPA' });
    t.emails.length = 0;
    await ask({ countryCode: 'CA', callsign: 'VE3OPA' });
    expect(t.emails[0]!.subject).toBe('Your request to join HamComms is being considered');

    t.emails.length = 0;
    const invited = await t.app.inject({
      method: 'POST',
      url: '/api/v1/invitations',
      headers: admin.headers,
      payload: { emails: ['invited@example.org'], role: 'operator' },
    });
    expect(invited.statusCode).toBe(201);
    t.emails.length = 0;
    await ask({ email: 'invited@example.org', callsign: 'N0INV' });
    expect(t.emails[0]).toMatchObject({ to: 'invited@example.org' });
    expect(t.emails[0]!.subject).toContain('invited');
  });

  it('FR-18.11 the trap field and a daily limit per address quietly drop requests', async () => {
    const trapped = await ask({ website: 'http://spam.example' });
    expect(trapped.statusCode).toBe(202);
    expect(t.emails).toHaveLength(0);
    for (let i = 0; i < 5; i += 1) await ask({});
    expect(t.emails).toHaveLength(3);
    // Asking again replaces the earlier request: only the latest link works.
    expect((await confirm(tokenFromEmail(t.emails[0]))).statusCode).toBe(404);
    expect((await confirm(tokenFromEmail(t.emails[2]))).statusCode).toBe(200);
  });

  it('FR-18.11 the daily limit covers every answer, so the form can’t flood a member’s mailbox', async () => {
    await createUser(t.db, { email: 'member@example.org' });
    for (let i = 0; i < 6; i += 1) await ask({ email: 'member@example.org' });
    expect(t.emails.filter((m) => m.to === 'member@example.org')).toHaveLength(3);
  });

  it('FR-3.4 an expired invitation isn’t revived by the form; approval replaces it', async () => {
    await t.app.inject({
      method: 'POST',
      url: '/api/v1/invitations',
      headers: admin.headers,
      payload: { emails: ['parker@example.org'], role: 'administrator' },
    });
    await t.db.update(invitations).set({ expiresAt: new Date(Date.now() - 1000) });
    t.emails.length = 0;
    await askAndConfirm({ countryCode: 'CA', callsign: 'VE3OPA' });
    // It became a request, not a fresh copy of the lapsed Administrator invitation.
    expect(await request()).toMatchObject({ status: 'review' });
    await t.app.inject({
      method: 'POST',
      url: `/api/v1/admin/invitation-requests/${(await request()).id}/decision`,
      headers: admin.headers,
      payload: { decision: 'approve' },
    });
    const rows = await t.db.select().from(invitations);
    expect(rows).toHaveLength(2);
    const open = rows.find((r) => r.revokedAt === null)!;
    expect(open).toMatchObject({ role: 'operator', approvalMethod: 'admin' });
  });

  it('FR-18.2 a confirmation link works once', async () => {
    await ask({ countryCode: 'CA', callsign: 'VE3OPA' });
    const token = tokenFromEmail(t.emails[0]);
    expect((await confirm(token)).statusCode).toBe(200);
    expect((await confirm(token)).statusCode).toBe(404);
  });

  it('the review queue and vouching need the right access', async () => {
    const operator = await signIn(t.app, (await createUser(t.db)).email);
    const res = await t.app.inject({
      method: 'GET',
      url: '/api/v1/admin/invitation-requests',
      headers: operator.headers,
    });
    expect(res.statusCode).toBe(403);
    expect((await t.app.inject({ method: 'GET', url: '/api/v1/vouch-requests' })).statusCode).toBe(
      401,
    );
  });
});
