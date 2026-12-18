import { and, desc, eq } from 'drizzle-orm';
import type { DbOrTx } from '../db/client.ts';
import { agreementAcceptances, agreements, type Agreement, type User } from '../db/schema/index.ts';
import { hasSecondFactor } from './mfa.service.ts';

/**
 * The newest version of an agreement: the Event Administrator agreement
 * (FR-1.15) unless the terms of use (FR-21.2) are asked for; undefined if
 * none is installed.
 */
export async function currentAgreement(
  db: DbOrTx,
  kind: 'event_admin' | 'terms' | 'privacy' = 'event_admin',
): Promise<Agreement | undefined> {
  const [row] = await db
    .select()
    .from(agreements)
    .where(eq(agreements.kind, kind))
    .orderBy(desc(agreements.version))
    .limit(1);
  return row;
}

/** The newest version of an agreement a member accepted, or null. */
export async function acceptedVersion(
  db: DbOrTx,
  userId: string,
  kind: 'event_admin' | 'terms' = 'event_admin',
): Promise<number | null> {
  const [row] = await db
    .select({ version: agreements.version })
    .from(agreementAcceptances)
    .innerJoin(agreements, eq(agreements.id, agreementAcceptances.agreementId))
    .where(and(eq(agreementAcceptances.userId, userId), eq(agreements.kind, kind)))
    .orderBy(desc(agreements.version))
    .limit(1);
  return row?.version ?? null;
}

/**
 * FR-21.2: the terms of use changed since the member last accepted them (or
 * they never did), so they are asked to accept the current version.
 */
export async function termsNeeded(db: DbOrTx, userId: string): Promise<boolean> {
  const current = await currentAgreement(db, 'terms');
  if (!current) return false;
  return (await acceptedVersion(db, userId, 'terms')) !== current.version;
}

/** Which of a member's roles are in effect, and what's missing for the rest. */
export interface RoleStanding {
  isAdmin: boolean;
  isEventAdmin: boolean;
  /** FR-1.16: holds a role that needs two-step sign-in, without it. */
  mfaSetupNeeded: boolean;
  /** FR-1.15: an Event Administrator who hasn't accepted the current agreement. */
  agreementNeeded: boolean;
}

/**
 * TR-5.20, FR-1.14–FR-1.16, FR-1.20, FR-2.9: Administrator and Event
 * Administrator rights apply only with two-step sign-in set up, and Event
 * Administrator rights only with the current agreement accepted, except
 * that Administrators have them anyway. Otherwise the member acts
 * as an Operator. Worked out on every request, so a change applies at once.
 */
export async function roleStanding(
  db: DbOrTx,
  user: Pick<User, 'id' | 'isAdmin' | 'isEventAdmin' | 'totpEnabledAt'>,
): Promise<RoleStanding> {
  if (!user.isAdmin && !user.isEventAdmin) {
    return { isAdmin: false, isEventAdmin: false, mfaSetupNeeded: false, agreementNeeded: false };
  }
  const mfa = await hasSecondFactor(db, user);
  let agreed = false;
  if (user.isEventAdmin) {
    const current = await currentAgreement(db);
    agreed = current !== undefined && (await acceptedVersion(db, user.id)) === current.version;
  }
  const isAdmin = user.isAdmin && mfa;
  return {
    isAdmin,
    // FR-1.20: Administrators have every Event Administrator right, without the agreement.
    isEventAdmin: isAdmin || (user.isEventAdmin && mfa && agreed),
    mfaSetupNeeded: !mfa,
    agreementNeeded: user.isEventAdmin && !user.isAdmin && !agreed,
  };
}

/** A role held as it is, for sample-data previews (the made-up people have no second factor). */
export const trustedStanding = (user: Pick<User, 'isAdmin' | 'isEventAdmin'>): RoleStanding => ({
  isAdmin: user.isAdmin,
  isEventAdmin: user.isAdmin || user.isEventAdmin,
  mfaSetupNeeded: false,
  agreementNeeded: false,
});
