import { ROLE_LABELS, type InvitationRole, type InvitationStatus } from '@hamcomms/shared';
import { and, eq, gt, inArray, isNull, sql } from 'drizzle-orm';
import { hashToken, randomToken } from '../../auth/tokens.ts';
import type { Config } from '../../config.ts';
import type { Database } from '../../db/client.ts';
import {
  invitationEvents,
  invitations,
  events,
  users,
  type Invitation,
} from '../../db/schema/index.ts';
import { invitationEmail } from '../../email/templates/auth-emails.ts';
import type { RouteDeps } from '../../lib/deps.ts';
import { getSettings } from '../settings/settings.repository.ts';

export function invitationStatus(inv: Invitation, now = new Date()): InvitationStatus {
  if (inv.acceptedAt) return 'accepted';
  if (inv.revokedAt) return 'revoked';
  if (inv.expiresAt <= now) return 'expired';
  return 'pending';
}

export function acceptUrl(config: Config, token: string): string {
  const url = new URL('/accept-invitation', config.APP_URL);
  url.searchParams.set('token', token);
  return url.toString();
}

/** Days until a new or resent invitation expires (FR-3.4, organization setting). */
async function expiryDate(db: Database): Promise<Date> {
  const { invitationExpiryDays } = await getSettings(db);
  return new Date(Date.now() + invitationExpiryDays * 24 * 60 * 60 * 1000);
}

/** Emails an invitation link (FR-3.3). */
export async function sendInvitationEmail(
  deps: Pick<RouteDeps, 'db' | 'config' | 'sendEmail'>,
  invitation: Pick<Invitation, 'email' | 'role' | 'expiresAt' | 'invitedBy'>,
  token: string,
  /** FR-4.20: the event the invitation also invites them to. */
  eventName?: string,
  /** FR-3.13: the group they join on accepting. */
  groupName?: string,
): Promise<void> {
  const { db, config, sendEmail } = deps;
  const { organizationName } = await getSettings(db);
  const [inviter] = invitation.invitedBy
    ? await db
        .select({ fullName: users.fullName })
        .from(users)
        .where(eq(users.id, invitation.invitedBy))
    : [];
  await sendEmail({
    to: invitation.email,
    ...invitationEmail({
      organizationName,
      roleLabel: ROLE_LABELS[invitation.role],
      inviterName: inviter?.fullName ?? null,
      acceptUrl: acceptUrl(config, token),
      expiresAt: invitation.expiresAt,
      ...(eventName ? { eventName } : {}),
      ...(groupName ? { groupName } : {}),
    }),
  });
}

/** Creates one invitation and returns its token (shown only in email, or by the CLI). */
export async function createInvitation(
  db: Database,
  input: {
    email: string;
    role: InvitationRole;
    eventIds: readonly string[];
    invitedBy: string | null;
    /** FR-18.9: how they were approved; an invitation by a member counts as vouching. */
    approvalMethod?: 'licence' | 'voucher' | 'invitation' | 'admin';
    approvedBy?: string | null;
    /** FR-3.13: a group they join on accepting. */
    groupId?: string | null;
    /** FR-16.2: from an import, offered when they accept. */
    fullName?: string | null;
    callsign?: string | null;
  },
): Promise<{ invitation: Invitation; token: string }> {
  const token = randomToken();
  const expiresAt = await expiryDate(db);
  const invitation = await db.transaction(async (tx) => {
    const [created] = await tx
      .insert(invitations)
      .values({
        email: input.email,
        role: input.role,
        tokenHash: hashToken(token),
        invitedBy: input.invitedBy,
        expiresAt,
        fullName: input.fullName ?? null,
        callsign: input.callsign ?? null,
        approvalMethod: input.approvalMethod ?? 'invitation',
        approvedBy: input.approvedBy === undefined ? input.invitedBy : input.approvedBy,
        groupId: input.groupId ?? null,
      })
      .returning();
    if (!created) throw new Error('Invitation was not created.');
    if (input.role === 'organizer' && input.eventIds.length > 0) {
      await tx
        .insert(invitationEvents)
        .values(input.eventIds.map((eventId) => ({ invitationId: created.id, eventId })));
    }
    return created;
  });
  return { invitation, token };
}

/** Replaces the token and expiry; the old link stops working (FR-3.6). */
export async function refreshInvitationToken(db: Database, id: string) {
  const token = randomToken();
  const [invitation] = await db
    .update(invitations)
    .set({ tokenHash: hashToken(token), expiresAt: await expiryDate(db) })
    .where(eq(invitations.id, id))
    .returning();
  if (!invitation) throw new Error('Invitation disappeared during resend.');
  return { invitation, token };
}

/** The invitation for a link, if it can still be accepted. */
export async function findOpenInvitation(db: Database, token: string) {
  const [invitation] = await db
    .select()
    .from(invitations)
    .where(
      and(
        eq(invitations.tokenHash, hashToken(token)),
        isNull(invitations.acceptedAt),
        isNull(invitations.revokedAt),
        gt(invitations.expiresAt, new Date()),
      ),
    );
  return invitation;
}

export async function eventsForInvitations(db: Database, ids: string[]) {
  if (ids.length === 0) return new Map<string, { id: string; name: string }[]>();
  const rows = await db
    .select({ invitationId: invitationEvents.invitationId, id: events.id, name: events.name })
    .from(invitationEvents)
    .innerJoin(events, eq(events.id, invitationEvents.eventId))
    .where(inArray(invitationEvents.invitationId, ids));
  const byInvitation = new Map<string, { id: string; name: string }[]>();
  for (const row of rows) {
    const list = byInvitation.get(row.invitationId) ?? [];
    list.push({ id: row.id, name: row.name });
    byInvitation.set(row.invitationId, list);
  }
  return byInvitation;
}

/** Emails that already have an account or an open invitation (FR-3.5). */
export async function conflictingEmails(db: Database, emails: readonly string[]) {
  const lowered = emails.map((e) => e.toLowerCase());
  const existingUsers = await db
    .select({ email: users.email })
    .from(users)
    .where(inArray(sql`lower(${users.email})`, lowered));
  const openInvitations = await db
    .select({ email: invitations.email })
    .from(invitations)
    .where(
      and(
        inArray(sql`lower(${invitations.email})`, lowered),
        isNull(invitations.acceptedAt),
        isNull(invitations.revokedAt),
      ),
    );
  return {
    withAccount: new Set(existingUsers.map((u) => u.email.toLowerCase())),
    alreadyInvited: new Set(openInvitations.map((i) => i.email.toLowerCase())),
  };
}
