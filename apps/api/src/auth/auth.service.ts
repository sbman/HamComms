import type { SessionUser } from '@raceorg/shared';
import { eq } from 'drizzle-orm';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { Config } from '../config.ts';
import type { Database } from '../db/client.ts';
import { raceRoles, users, type User } from '../db/schema/index.ts';
import { getSettingsCached } from '../modules/settings/settings.repository.ts';
import { createSession, setSessionCookies } from './sessions.ts';

/**
 * FR-2.9: when the organization requires it, an Administrator without
 * two-step sign-in has only Operator rights until they set it up.
 */
export const mfaSetupNeeded = (
  user: Pick<User, 'isAdmin' | 'totpEnabledAt'>,
  settings: { requireAdminMfa: boolean },
) => settings.requireAdminMfa && user.isAdmin && user.totpEnabledAt === null;

export async function sessionUserFor(db: Database, user: User): Promise<SessionUser> {
  const setupNeeded = mfaSetupNeeded(user, await getSettingsCached(db));
  const roles = await db
    .select({ raceId: raceRoles.raceId, role: raceRoles.role })
    .from(raceRoles)
    .where(eq(raceRoles.userId, user.id));
  return {
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    callsign: user.callsign,
    kind: user.kind,
    isAdmin: user.isAdmin && !setupNeeded,
    coordinatorRaceIds: roles.filter((r) => r.role === 'coordinator').map((r) => r.raceId),
    organizerRaceIds: roles.filter((r) => r.role === 'organizer').map((r) => r.raceId),
    contactSharing: user.contactSharing,
    themePreference: user.themePreference,
    ...(setupNeeded ? { mfaSetupNeeded: true } : {}),
  };
}

/** Starts a session for a user, sets the cookies, and records the login time. */
export async function signIn(
  db: Database,
  config: Config,
  request: FastifyRequest,
  reply: FastifyReply,
  user: User,
): Promise<SessionUser> {
  const session = await createSession(db, user.id, {
    maxAgeDays: config.SESSION_MAX_AGE_DAYS,
    ipAddress: request.ip,
    userAgent: request.headers['user-agent'],
  });
  setSessionCookies(reply, session, config.NODE_ENV === 'production');
  await db
    .update(users)
    .set({ lastLoginAt: new Date(), failedLoginCount: 0, lockedUntil: null })
    .where(eq(users.id, user.id));
  return sessionUserFor(db, user);
}
