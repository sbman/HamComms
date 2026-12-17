import type { MfaMethods } from '@hamcomms/shared';
import { and, count, eq } from 'drizzle-orm';
import type { DbOrTx } from '../db/client.ts';
import { mfaRecoveryCodes, securityKeys, users, type User } from '../db/schema/index.ts';
import { hashRecoveryCode, newRecoveryCodes } from './mfa.ts';

/**
 * Two-step sign-in (FR-2.9, TR-5.8) is on while a person has an authenticator
 * app, at least one security key, or both. Recovery codes belong to two-step
 * sign-in as a whole: made when it is first turned on, removed when the last
 * method goes.
 */

type UserRef = Pick<User, 'id' | 'totpEnabledAt'>;

export async function mfaMethods(db: DbOrTx, user: UserRef): Promise<MfaMethods> {
  const [keys] = await db
    .select({ n: count() })
    .from(securityKeys)
    .where(eq(securityKeys.userId, user.id));
  return { totp: user.totpEnabledAt !== null, securityKey: (keys?.n ?? 0) > 0 };
}

export async function hasSecondFactor(db: DbOrTx, user: UserRef): Promise<boolean> {
  const methods = await mfaMethods(db, user);
  return methods.totp || methods.securityKey;
}

/** Replaces a user's recovery codes; returns the new ones (shown once). */
export async function replaceRecoveryCodes(db: DbOrTx, userId: string): Promise<string[]> {
  const codes = newRecoveryCodes();
  await db.delete(mfaRecoveryCodes).where(eq(mfaRecoveryCodes.userId, userId));
  await db
    .insert(mfaRecoveryCodes)
    .values(codes.map((code) => ({ userId, codeHash: hashRecoveryCode(code) })));
  return codes;
}

/** After removing a method: with none left, two-step sign-in is off and the codes go too. */
export async function removeCodesIfOff(db: DbOrTx, userId: string): Promise<boolean> {
  const [user] = await db
    .select({ id: users.id, totpEnabledAt: users.totpEnabledAt })
    .from(users)
    .where(eq(users.id, userId));
  if (user && (await hasSecondFactor(db, user))) return false;
  await db.delete(mfaRecoveryCodes).where(eq(mfaRecoveryCodes.userId, userId));
  return true;
}

/** Ends a user's two-step sign-in: app, pending setup, security keys and recovery codes. */
export async function clearMfa(db: DbOrTx, userId: string): Promise<void> {
  await db
    .update(users)
    .set({ totpSecret: null, totpPendingSecret: null, totpEnabledAt: null, totpLastStep: null })
    .where(eq(users.id, userId));
  await db.delete(securityKeys).where(eq(securityKeys.userId, userId));
  await db.delete(mfaRecoveryCodes).where(eq(mfaRecoveryCodes.userId, userId));
}

/** How many security keys each person has (people with none are left out), for account lists. */
export async function securityKeyCounts(db: DbOrTx): Promise<Map<string, number>> {
  const rows = await db
    .select({ userId: securityKeys.userId, n: count() })
    .from(securityKeys)
    .groupBy(securityKeys.userId);
  return new Map(rows.map((r) => [r.userId, r.n]));
}

/** One of this user's security keys, or undefined. */
export async function ownKey(db: DbOrTx, userId: string, keyId: string) {
  const [key] = await db
    .select()
    .from(securityKeys)
    .where(and(eq(securityKeys.id, keyId), eq(securityKeys.userId, userId)));
  return key;
}
