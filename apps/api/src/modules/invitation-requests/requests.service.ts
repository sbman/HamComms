import type { InvitationRequestInput } from '@hamcomms/shared';
import { and, desc, eq, inArray, isNull, lt, sql } from 'drizzle-orm';
import type { z } from 'zod';
import type { invitationRequestSchema } from '@hamcomms/shared';
import { hashToken, randomToken } from '../../auth/tokens.ts';
import type { Config } from '../../config.ts';
import type { Database } from '../../db/client.ts';
import {
  invitationRequests,
  invitations,
  requestFormUses,
  users,
  type InvitationRequest,
} from '../../db/schema/index.ts';
import type { EmailMessage } from '../../email/mailer.ts';
import {
  alreadyMemberEmail,
  requestConfirmEmail,
  requestDeclinedEmail,
  requestPendingEmail,
  requestReviewEmail,
  requestTooSoonEmail,
  vouchRequestEmail,
  vouchTooNewEmail,
} from '../../email/templates/request-emails.ts';
import { recordAudit } from '../../lib/audit.ts';
import { checkLicence, type LicenceSource } from '../../licences/licences.ts';
import { administratorEmails } from '../groups/groups.service.ts';
import { formerHolder } from '../profile/callsign-changes.ts';
import {
  createInvitation,
  refreshInvitationToken,
  sendInvitationEmail,
} from '../invitations/invitations.service.ts';
import { getSettings } from '../settings/settings.repository.ts';

export interface RequestDeps {
  db: Database;
  config: Config;
  sendEmail: (message: EmailMessage) => Promise<unknown>;
  /** The licence check's sources, live first (TR-13.4). */
  licenceSources: LicenceSource[];
}

/** Unconfirmed requests are deleted after this (FR-18.2). */
const CONFIRM_DAYS = 7;
const MAX_REQUESTS_PER_EMAIL_PER_DAY = 3;

const url = (config: Config, path: string) => new URL(path, config.APP_URL).toString();
const day = (date: Date) =>
  date.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC',
  });

const SYSTEM = { system: 'Invitation requests' };

/** One step of deciding a request, in the audit log (FR-16.3). */
const auditStep = (db: Database, request: InvitationRequest, changes: Record<string, unknown>) =>
  recordAudit(db, SYSTEM, {
    action: 'update',
    entityType: 'invitation-request',
    entityId: request.id,
    label: `${request.fullName} (${request.callsign})`,
    changes,
  });

const voucherName = (v: { fullName: string; callsign: string | null }) =>
  v.callsign ? `${v.fullName} (${v.callsign})` : v.fullName;

/**
 * FR-18.1–FR-18.3: records a request and emails a confirmation link, or, when
 * the address already has an account, an invitation or a request, emails the
 * right next step instead. The caller answers the same either way (NFR-2.9).
 */
export async function submitRequest(
  deps: RequestDeps,
  input: z.output<typeof invitationRequestSchema>,
): Promise<void> {
  const { db, config, sendEmail } = deps;
  const email = input.email.toLowerCase();
  // FR-18.11: a few uses a day per address, whatever they send; the rest are
  // quietly dropped, so the form can't be used to flood someone's mailbox.
  const emailHash = hashToken(email);
  const [recent] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(requestFormUses)
    .where(
      and(
        eq(requestFormUses.emailHash, emailHash),
        sql`${requestFormUses.createdAt} > now() - interval '1 day'`,
      ),
    );
  if ((recent?.n ?? 0) >= MAX_REQUESTS_PER_EMAIL_PER_DAY) return;
  await db.insert(requestFormUses).values({ emailHash });

  const [member] = await db
    .select({ id: users.id })
    .from(users)
    .where(sql`lower(${users.email}) = ${email}`);
  if (member) {
    await sendEmail({
      to: email,
      ...alreadyMemberEmail({
        signInUrl: url(config, '/login'),
        resetUrl: url(config, '/forgot-password'),
      }),
    });
    return;
  }
  // An invitation already on its way: send it again with a fresh link. An
  // expired one isn't revived: its inviter let it lapse (FR-3.4).
  const [invited] = await db
    .select()
    .from(invitations)
    .where(
      and(
        sql`lower(${invitations.email}) = ${email}`,
        isNull(invitations.acceptedAt),
        isNull(invitations.revokedAt),
        sql`${invitations.expiresAt} > now()`,
      ),
    );
  if (invited) {
    const refreshed = await refreshInvitationToken(db, invited.id);
    await sendInvitationEmail(deps, refreshed.invitation, refreshed.token);
    return;
  }
  const [previous] = await db
    .select()
    .from(invitationRequests)
    .where(sql`lower(${invitationRequests.email}) = ${email}`)
    .orderBy(desc(invitationRequests.createdAt))
    .limit(1);
  if (previous && ['checking', 'vouching', 'review'].includes(previous.status)) {
    await sendEmail({ to: email, ...requestPendingEmail() });
    return;
  }
  if (previous?.status === 'declined' && previous.decidedAt) {
    const { requestRetryDays } = await getSettings(db);
    const after = new Date(previous.decidedAt.getTime() + requestRetryDays * 86_400_000);
    if (after > new Date()) {
      await sendEmail({ to: email, ...requestTooSoonEmail({ after: day(after) }) });
      return;
    }
  }
  // An unconfirmed earlier request is replaced by this one: its link stops
  // working, and the row stays (until the hourly clean-up) so it still counts
  // towards the daily limit.
  if (previous?.status === 'unconfirmed')
    await db
      .update(invitationRequests)
      .set({ confirmTokenHash: null })
      .where(eq(invitationRequests.id, previous.id));
  const token = randomToken();
  const [created] = await db
    .insert(invitationRequests)
    .values({
      fullName: input.fullName,
      callsign: input.callsign,
      email,
      countryCode: input.countryCode,
      voucherCallsign: input.voucherCallsign,
      note: input.note,
      confirmTokenHash: hashToken(token),
    })
    .returning();
  await recordAudit(db, SYSTEM, {
    action: 'create',
    entityType: 'invitation-request',
    entityId: created!.id,
    label: `${input.fullName} (${input.callsign})`,
  });
  await sendEmail({
    to: email,
    ...requestConfirmEmail({ url: url(config, `/request-invitation/confirm?token=${token}`) }),
  });
}

/** FR-18.2: the confirmation link. Returns the request to check, or null if the link isn't valid. */
export async function confirmRequest(db: Database, token: string): Promise<string | null> {
  const [request] = await db
    .update(invitationRequests)
    .set({ status: 'checking', confirmedAt: new Date(), confirmTokenHash: null })
    .where(
      and(
        eq(invitationRequests.confirmTokenHash, hashToken(token)),
        eq(invitationRequests.status, 'unconfirmed'),
        sql`${invitationRequests.createdAt} > now() - make_interval(days => ${CONFIRM_DAYS})`,
      ),
    )
    .returning({ id: invitationRequests.id });
  return request?.id ?? null;
}

/** Sends the invitation for an approved request (FR-18.4, FR-18.6, FR-18.7, FR-18.9). */
export async function approveRequest(
  deps: RequestDeps,
  request: InvitationRequest,
  method: 'licence' | 'voucher' | 'admin',
  approvedBy: { userId: string; fullName: string; callsign: string | null } | null,
): Promise<void> {
  const { db } = deps;
  // Someone may have invited them meanwhile: send that invitation again
  // (one open invitation per address), recording this approval on it.
  const [open] = await db
    .select({ id: invitations.id, expiresAt: invitations.expiresAt })
    .from(invitations)
    .where(
      and(
        sql`lower(${invitations.email}) = ${request.email.toLowerCase()}`,
        isNull(invitations.acceptedAt),
        isNull(invitations.revokedAt),
      ),
    );
  // A lapsed invitation (perhaps for another role) is set aside, not revived.
  const lapsed = open && open.expiresAt.getTime() <= Date.now();
  if (open && lapsed)
    await db.update(invitations).set({ revokedAt: new Date() }).where(eq(invitations.id, open.id));
  const { invitation, token } =
    open && !lapsed
      ? await refreshInvitationToken(db, open.id)
      : await createInvitation(db, {
          email: request.email,
          role: 'operator',
          eventIds: [],
          invitedBy: method === 'admin' ? (approvedBy?.userId ?? null) : null,
          approvalMethod: method,
          approvedBy: approvedBy?.userId ?? null,
        });
  await db
    .update(invitationRequests)
    .set({
      status: 'approved',
      approvalMethod: method,
      decidedBy: approvedBy?.userId ?? null,
      decidedAt: new Date(),
      invitationId: invitation.id,
    })
    .where(eq(invitationRequests.id, request.id));
  await recordAudit(db, approvedBy ?? SYSTEM, {
    action: 'update',
    entityType: 'invitation-request',
    entityId: request.id,
    label: `${request.fullName} (${request.callsign})`,
    changes: { approved: method },
  });
  await sendInvitationEmail(deps, invitation, token);
}

/** FR-18.7: on to the Administrators' review queue. */
async function toReview(deps: RequestDeps, request: InvitationRequest, reason: string) {
  const { db, config, sendEmail } = deps;
  await db
    .update(invitationRequests)
    .set({ status: 'review' })
    .where(eq(invitationRequests.id, request.id));
  await auditStep(db, request, { 'sent to review': reason });
  for (const to of await administratorEmails(db))
    await sendEmail({
      to,
      ...requestReviewEmail({
        name: request.fullName,
        callsign: request.callsign,
        url: url(config, '/admin/requests'),
      }),
    });
}

/** A callsign that already belongs to someone needs a person to look (FR-18.7). */
async function callsignTaken(db: Database, callsign: string) {
  const [row] = await db.select({ id: users.id }).from(users).where(eq(users.callsign, callsign));
  return !!row;
}

/**
 * Decides a confirmed request (FR-18.4–FR-18.7): a matching active U.S.
 * licence approves it; otherwise a named voucher is asked; otherwise it goes
 * to review. Runs from the job queue.
 */
export async function processRequest(deps: RequestDeps, id: string): Promise<void> {
  const { db, config, sendEmail } = deps;
  const [request] = await db
    .select()
    .from(invitationRequests)
    .where(and(eq(invitationRequests.id, id), eq(invitationRequests.status, 'checking')));
  if (!request) return;
  const settings = await getSettings(db);
  const taken = await callsignTaken(db, request.callsign);

  // FR-18.4, TR-13.5: U.S. by the country chosen, not the callsign's format.
  if (request.countryCode === 'US' && settings.licenceCheckEnabled && !taken) {
    const check = await checkLicence(deps.licenceSources, request.callsign, request.fullName);
    await db
      .update(invitationRequests)
      .set({
        licenceSource: check.source,
        licenceResult: check.result,
        licenceName: check.licenceName,
      })
      .where(eq(invitationRequests.id, request.id));
    // FR-16.3: what was asked of callook.info or the FCC copy, and the outcome.
    await auditStep(db, request, {
      'licence check': check.result,
      ...(check.licenceName ? { 'licence name': check.licenceName } : {}),
      ...Object.fromEntries(check.lookups.map((l, i) => [`lookup ${i + 1}`, l])),
    });
    if (check.result === 'match') return approveRequest(deps, request, 'licence', null);
  } else {
    await db
      .update(invitationRequests)
      .set({ licenceResult: 'not_checked' })
      .where(eq(invitationRequests.id, request.id));
    await auditStep(db, request, {
      'licence check':
        request.countryCode !== 'US'
          ? `not checked: licensed in ${request.countryCode}, not the U.S.`
          : taken
            ? 'not checked: a member already has this callsign'
            : 'not checked: turned off in Settings',
    });
  }

  // FR-18.6: a named member who can vouch.
  if (request.voucherCallsign && !taken) {
    const [current] = await db
      .select()
      .from(users)
      .where(eq(users.callsign, request.voucherCallsign));
    // FR-7.15: a member named by a callsign they used to have, if nobody has it now.
    const named = current ?? (await formerHolder(db, request.voucherCallsign));
    const voucher =
      named && named.kind === 'operator' && !named.deactivatedAt && !named.archivedAt
        ? named
        : undefined;
    if (!voucher) {
      await db
        .update(invitationRequests)
        .set({ voucherAnswer: 'not_found' })
        .where(eq(invitationRequests.id, request.id));
      await auditStep(db, request, {
        voucher: `${request.voucherCallsign}: no member has this callsign`,
      });
      return toReview(deps, request, 'the named voucher isn’t a member');
    }
    const ageDays = (Date.now() - voucher.createdAt.getTime()) / 86_400_000;
    if (ageDays < settings.inviteMinAccountDays) {
      await db
        .update(invitationRequests)
        .set({ voucherId: voucher.id, voucherAnswer: 'too_new', voucherAnsweredAt: new Date() })
        .where(eq(invitationRequests.id, request.id));
      await sendEmail({
        to: voucher.email,
        ...vouchTooNewEmail({ name: request.fullName, days: settings.inviteMinAccountDays }),
      });
      await auditStep(db, request, {
        voucher: `${voucherName(voucher)}: account under ${settings.inviteMinAccountDays} days old, can’t vouch yet`,
      });
      return toReview(deps, request, 'the voucher’s account is too new');
    }
    await db
      .update(invitationRequests)
      .set({ status: 'vouching', voucherId: voucher.id, voucherAskedAt: new Date() })
      .where(eq(invitationRequests.id, request.id));
    await auditStep(db, request, { voucher: `${voucherName(voucher)} asked to vouch` });
    await sendEmail({
      to: voucher.email,
      ...vouchRequestEmail({
        name: request.fullName,
        callsign: request.callsign,
        url: url(config, '/vouch'),
      }),
    });
    return;
  }
  return toReview(
    deps,
    request,
    taken
      ? 'a member already has this callsign'
      : 'not approved by the licence check, and no voucher named',
  );
}

/** FR-18.6: the voucher vouches (approving the request) or declines (on to review). */
export async function answerVouch(
  deps: RequestDeps,
  voucher: { userId: string; fullName: string; callsign: string | null },
  id: string,
  vouch: boolean,
): Promise<boolean> {
  const { db } = deps;
  const [request] = await db
    .select()
    .from(invitationRequests)
    .where(
      and(
        eq(invitationRequests.id, id),
        eq(invitationRequests.voucherId, voucher.userId),
        eq(invitationRequests.status, 'vouching'),
      ),
    );
  if (!request) return false;
  await db
    .update(invitationRequests)
    .set({ voucherAnswer: vouch ? 'vouched' : 'declined', voucherAnsweredAt: new Date() })
    .where(eq(invitationRequests.id, request.id));
  await recordAudit(db, voucher, {
    action: 'update',
    entityType: 'invitation-request',
    entityId: request.id,
    label: `${request.fullName} (${request.callsign})`,
    changes: { vouch: vouch ? 'vouched' : 'declined' },
  });
  if (vouch) await approveRequest(deps, request, 'voucher', voucher);
  else await toReview(deps, request, 'the voucher declined');
  return true;
}

/** FR-18.7, FR-18.8: an Administrator declines a request; the requester is told. */
export async function declineRequest(
  deps: RequestDeps,
  admin: { userId: string; fullName: string; callsign: string | null },
  request: InvitationRequest,
  reason: string | null,
) {
  const { db, sendEmail } = deps;
  await db
    .update(invitationRequests)
    .set({
      status: 'declined',
      decidedBy: admin.userId,
      decidedAt: new Date(),
      declineReason: reason,
    })
    .where(eq(invitationRequests.id, request.id));
  await recordAudit(db, admin, {
    action: 'update',
    entityType: 'invitation-request',
    entityId: request.id,
    label: `${request.fullName} (${request.callsign})`,
    changes: { declined: reason ?? true },
  });
  const { requestRetryDays } = await getSettings(db);
  await sendEmail({
    to: request.email,
    ...requestDeclinedEmail({
      reason,
      retryAfter: day(new Date(Date.now() + requestRetryDays * 86_400_000)),
    }),
  });
}

/**
 * Housekeeping (FR-18.2, FR-18.7, FR-18.9): vouchers who didn't answer in
 * time send the request to review; unconfirmed requests go after 7 days;
 * decided requests' details go after the retention period.
 */
export async function maintainRequests(deps: RequestDeps): Promise<void> {
  const { db } = deps;
  const settings = await getSettings(db);
  const late = await db
    .select()
    .from(invitationRequests)
    .where(
      and(
        eq(invitationRequests.status, 'vouching'),
        lt(
          invitationRequests.voucherAskedAt,
          sql`now() - make_interval(days => ${settings.voucherResponseDays})`,
        ),
      ),
    );
  for (const request of late) {
    await db
      .update(invitationRequests)
      .set({ voucherAnswer: 'no_answer' })
      .where(eq(invitationRequests.id, request.id));
    await auditStep(db, request, {
      voucher: `didn’t answer within ${settings.voucherResponseDays} days`,
    });
    await toReview(deps, request, 'the voucher didn’t answer in time');
  }
  await db
    .delete(invitationRequests)
    .where(
      and(
        eq(invitationRequests.status, 'unconfirmed'),
        sql`${invitationRequests.createdAt} < now() - make_interval(days => ${CONFIRM_DAYS})`,
      ),
    );
  await db
    .delete(requestFormUses)
    .where(sql`${requestFormUses.createdAt} < now() - interval '1 day'`);
  await db
    .delete(invitationRequests)
    .where(
      and(
        inArray(invitationRequests.status, ['approved', 'declined']),
        sql`${invitationRequests.decidedAt} < now() - make_interval(days => ${settings.requestRetentionDays})`,
      ),
    );
}

export type { InvitationRequestInput };
