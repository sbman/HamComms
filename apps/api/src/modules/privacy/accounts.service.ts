import { and, count, eq, isNull, ne, notInArray, sql } from 'drizzle-orm';
import { deleteUserSessions } from '../../auth/sessions.ts';
import type { Database } from '../../db/client.ts';
import {
  assignments,
  callsignChanges,
  emailChangeTokens,
  eventInvitations,
  invitations,
  eventRequests,
  eventRoles,
  events,
  gearItems,
  groupMembers,
  groups,
  mfaChallenges,
  mfaRecoveryCodes,
  passwordResetTokens,
  securityKeys,
  users,
  type User,
} from '../../db/schema/index.ts';
import type { EmailMessage } from '../../email/mailer.ts';
import { accountClosedEmail } from '../../email/templates/privacy-emails.ts';
import { recordAudit } from '../../lib/audit.ts';
import { conflict } from '../../lib/errors.ts';
import { orphanEvents } from '../event-admin/event-admin.routes.ts';

/** How a closed account appears wherever it is still mentioned (FR-21.4). */
export const FORMER_MEMBER = 'Former member';

/**
 * Why an account can't be closed yet, or null: the last active Administrator
 * (FR-1.4), or the only Group Manager of a group (FR-17.4).
 */
export async function closingBlocked(db: Database, user: User): Promise<string | null> {
  if (user.isAdmin) {
    const [{ others } = { others: 0 }] = await db
      .select({ others: count() })
      .from(users)
      .where(
        and(
          eq(users.isAdmin, true),
          isNull(users.deactivatedAt),
          isNull(users.archivedAt),
          ne(users.id, user.id),
        ),
      );
    if (others === 0) return 'This is the only active Administrator account.';
  }
  const managed = await db
    .select({ groupId: groupMembers.groupId, name: groups.name })
    .from(groupMembers)
    .innerJoin(groups, eq(groups.id, groupMembers.groupId))
    .where(and(eq(groupMembers.userId, user.id), eq(groupMembers.role, 'manager')));
  for (const g of managed) {
    const [{ n } = { n: 0 }] = await db
      .select({ n: count() })
      .from(groupMembers)
      .where(
        and(
          eq(groupMembers.groupId, g.groupId),
          eq(groupMembers.role, 'manager'),
          ne(groupMembers.userId, user.id),
        ),
      );
    if (n === 0)
      return `They are the only Group Manager of ${g.name}; make someone else one first.`;
  }
  return null;
}

/**
 * FR-21.4, FR-15.15, TR-5.2: closes an account. Its profile, contact
 * details, home location, gear, groups, roles, sign-in methods and pending
 * requests go; its sessions end; its events are left without an owner
 * (FR-1.17). The row stays, emptied, so worked assignments, history and
 * reports read "Former member". Only the name is recorded in the audit log.
 */
export async function closeAccount(
  deps: { db: Database; sendEmail: (message: EmailMessage) => Promise<unknown> },
  user: User,
  by: { userId: string; fullName: string; callsign: string | null } | { system: string },
): Promise<void> {
  const { db } = deps;
  if (user.closedAt) return;
  const blocked = await closingBlocked(db, user);
  if (blocked) throw conflict(blocked);
  const byAdministrator = !('userId' in by) || by.userId !== user.id;
  await deps.sendEmail({ to: user.email, ...accountClosedEmail({ byAdministrator }) });
  await db.transaction(async (tx) => {
    await orphanEvents(tx, user.id);
    // Events still to come: they won't be there.
    const ended = tx
      .select({ id: events.id })
      .from(events)
      .where(sql`${events.endDate} < (now() AT TIME ZONE 'UTC')::date`);
    await tx
      .delete(assignments)
      .where(and(eq(assignments.userId, user.id), notInArray(assignments.eventId, ended)));
    await tx
      .delete(eventRequests)
      .where(and(eq(eventRequests.userId, user.id), notInArray(eventRequests.eventId, ended)));
    for (const table of [
      gearItems,
      groupMembers,
      eventRoles,
      mfaRecoveryCodes,
      mfaChallenges,
      securityKeys,
      passwordResetTokens,
      emailChangeTokens,
      callsignChanges,
    ])
      await tx.delete(table).where(eq(table.userId, user.id));
    await tx.delete(eventInvitations).where(eq(eventInvitations.userId, user.id));
    // Kept requests (past events) lose their free text; the invitation they
    // accepted loses their address.
    await tx.update(eventRequests).set({ notes: null }).where(eq(eventRequests.userId, user.id));
    await tx
      .update(invitations)
      .set({ email: `closed-${user.id}@closed.invalid` })
      .where(eq(invitations.acceptedUserId, user.id));
    const now = new Date();
    await tx
      .update(users)
      .set({
        fullName: FORMER_MEMBER,
        email: `closed-${user.id}@closed.invalid`,
        passwordHash: '!closed',
        callsign: null,
        mobilePhone: null,
        secondaryPhone: null,
        mailingAddress: null,
        tshirtSize: null,
        licenseClass: null,
        emergencyContactName: null,
        emergencyContactPhone: null,
        contactSharing: false,
        groupContactSharing: false,
        homeLabel: null,
        homeLatitude: null,
        homeLongitude: null,
        homeCountryCode: null,
        homeRegionName: null,
        homeCounty: null,
        operatorSearchOptIn: false,
        isAdmin: false,
        isEventAdmin: false,
        totpSecret: null,
        totpPendingSecret: null,
        totpEnabledAt: null,
        closedAt: now,
        closureNoticeSentAt: null,
        deactivatedAt: user.deactivatedAt ?? now,
        archivedAt: user.archivedAt ?? now,
      })
      .where(eq(users.id, user.id));
    await deleteUserSessions(tx, user.id);
    await recordAudit(tx, by, {
      action: 'close',
      entityType: 'user',
      entityId: user.id,
      label: user.callsign ? `${user.fullName} (${user.callsign})` : user.fullName,
    });
  });
}
