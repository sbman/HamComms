import { US_LICENSE_CLASSES } from '@hamcomms/shared';
import { and, desc, eq, isNull, ne } from 'drizzle-orm';
import type { Config } from '../../config.ts';
import type { Database } from '../../db/client.ts';
import { callsignChanges, users, type User } from '../../db/schema/index.ts';
import type { EmailMessage } from '../../email/mailer.ts';
import { callsignChangedEmail } from '../../email/templates/request-emails.ts';
import { noteHelperMatch } from '../helpers/helpers.service.ts';
import { recordAudit } from '../../lib/audit.ts';
import { checkLicence, type LicenceSource } from '../../licences/licences.ts';

type Who = { userId: string; fullName: string; callsign: string | null };

/**
 * FR-7.14: records a callsign change, whoever made it, in the account's
 * callsign history and the audit log, emails the account's address, and asks
 * for the new callsign's licence check (FR-7.16), which runs from the job queue.
 */
export async function recordCallsignChange(
  deps: {
    db: Database;
    config: Config;
    sendEmail: (message: EmailMessage) => Promise<unknown>;
    checkCallsign: (changeId: string) => Promise<unknown>;
  },
  before: User,
  after: User,
  by: Who,
): Promise<void> {
  const { db, config, sendEmail } = deps;
  // FR-14.7: a callsign a helper has (including a first one, FR-7.19) is offered as a match.
  if (after.callsign && before.callsign !== after.callsign) await noteHelperMatch(deps, after);
  if (!before.callsign || !after.callsign || before.callsign === after.callsign) return;
  const [change] = await db
    .insert(callsignChanges)
    .values({
      userId: after.id,
      oldCallsign: before.callsign,
      newCallsign: after.callsign,
      changedBy: by.userId,
    })
    .returning();
  await recordAudit(db, by, {
    action: 'update',
    entityType: 'user',
    entityId: after.id,
    label: after.fullName,
    changes: { callsign: [before.callsign, after.callsign] },
  });
  await sendEmail({
    to: after.email,
    ...callsignChangedEmail({
      oldCallsign: before.callsign,
      newCallsign: after.callsign,
      byAdministrator: by.userId !== after.id,
      profileUrl: new URL('/profile', config.APP_URL).toString(),
    }),
  });
  await deps.checkCallsign(change!.id);
}

/** A U.S. licence class on the profile is how we know the licence is American (TR-13.5). */
const isUsLicence = (licenseClass: string | null) =>
  (US_LICENSE_CLASSES as readonly string[]).includes(licenseClass ?? '');

/**
 * FR-7.16: checks a changed callsign against the U.S. licence data, as the
 * licence check of requests does. The result is recorded for Administrators;
 * it never undoes the change.
 */
export async function checkCallsignChange(
  deps: { db: Database; licenceSources: LicenceSource[] },
  changeId: string,
): Promise<void> {
  const { db } = deps;
  const [row] = await db
    .select({ change: callsignChanges, user: users })
    .from(callsignChanges)
    .innerJoin(users, eq(users.id, callsignChanges.userId))
    .where(and(eq(callsignChanges.id, changeId), isNull(callsignChanges.checkedAt)));
  if (!row) return;
  const { change, user } = row;
  const label = `${user.fullName} (${change.newCallsign})`;
  if (!isUsLicence(user.licenseClass)) {
    await db
      .update(callsignChanges)
      .set({ licenceResult: 'not_checked', checkedAt: new Date() })
      .where(eq(callsignChanges.id, change.id));
    await recordAudit(
      db,
      { system: 'Licence check' },
      {
        action: 'update',
        entityType: 'user',
        entityId: user.id,
        label,
        changes: {
          'callsign check': `not checked: ${user.licenseClass ? `licence class “${user.licenseClass}” isn’t a U.S. class` : 'no licence class on the profile'}`,
        },
      },
    );
    return;
  }
  const check = await checkLicence(deps.licenceSources, change.newCallsign, user.fullName);
  await db
    .update(callsignChanges)
    .set({
      licenceSource: check.source,
      licenceResult: check.result,
      licenceName: check.licenceName,
      checkedAt: new Date(),
    })
    .where(eq(callsignChanges.id, change.id));
  await recordAudit(
    db,
    { system: 'Licence check' },
    {
      action: 'update',
      entityType: 'user',
      entityId: user.id,
      label,
      changes: {
        'callsign check': check.result,
        ...(check.licenceName ? { 'licence name': check.licenceName } : {}),
        ...Object.fromEntries(check.lookups.map((l, i) => [`lookup ${i + 1}`, l])),
      },
    },
  );
}

/** A member's earlier callsigns, newest first, without repeats or the current one (FR-7.15). */
export async function previousCallsigns(db: Database, user: Pick<User, 'id' | 'callsign'>) {
  const rows = await db
    .select({ callsign: callsignChanges.oldCallsign })
    .from(callsignChanges)
    .where(eq(callsignChanges.userId, user.id))
    .orderBy(desc(callsignChanges.createdAt));
  return [...new Set(rows.map((r) => r.callsign))].filter((c) => c !== user.callsign);
}

/** A member's callsign history with the licence checks, for Administrators (FR-7.16). */
export async function callsignHistory(db: Database, userId: string) {
  const rows = await db
    .select({
      change: callsignChanges,
      changedBy: users.fullName,
    })
    .from(callsignChanges)
    .leftJoin(users, eq(users.id, callsignChanges.changedBy))
    .where(eq(callsignChanges.userId, userId))
    .orderBy(desc(callsignChanges.createdAt));
  return rows.map(({ change, changedBy }) => ({
    oldCallsign: change.oldCallsign,
    newCallsign: change.newCallsign,
    changedAt: change.createdAt.toISOString(),
    changedBy: change.changedBy === userId ? 'themselves' : (changedBy ?? 'a former member'),
    licence: {
      result: change.licenceResult,
      source: change.licenceSource,
      name: change.licenceName,
      checkedAt: change.checkedAt?.toISOString() ?? null,
    },
  }));
}

/**
 * The member who used to have a callsign, when nobody has it now (FR-7.15):
 * the most recent one to give it up. A callsign someone holds today always
 * means them.
 */
export async function formerHolder(db: Database, callsign: string): Promise<User | null> {
  const [current] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.callsign, callsign));
  if (current) return null;
  const [row] = await db
    .select({ user: users })
    .from(callsignChanges)
    .innerJoin(users, eq(users.id, callsignChanges.userId))
    .where(and(eq(callsignChanges.oldCallsign, callsign), ne(users.callsign, callsign)))
    .orderBy(desc(callsignChanges.createdAt))
    .limit(1);
  return row?.user ?? null;
}
