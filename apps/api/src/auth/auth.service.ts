import type { SessionUser } from '@hamcomms/shared';
import { eq } from 'drizzle-orm';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { Config } from '../config.ts';
import type { Database } from '../db/client.ts';
import { eventRoles, users, type User } from '../db/schema/index.ts';
import { getSettingsCached } from '../modules/settings/settings.repository.ts';
import { hasSecondFactor } from './mfa.service.ts';
import { createSession, setSessionCookies } from './sessions.ts';

/**
 * FR-2.9: when the organization requires it, an Administrator without
 * two-step sign-in (an authenticator app or a security key) has only Operator
 * rights until they set it up.
 */
export async function mfaSetupNeeded(
  db: Database,
  user: Pick<User, 'id' | 'isAdmin' | 'totpEnabledAt'>,
): Promise<boolean> {
  if (!user.isAdmin || user.totpEnabledAt !== null) return false;
  if (!(await getSettingsCached(db)).requireAdminMfa) return false;
  return !(await hasSecondFactor(db, user));
}

export async function sessionUserFor(db: Database, user: User): Promise<SessionUser> {
  const setupNeeded = await mfaSetupNeeded(db, user);
  const roles = await db
    .select({ eventId: eventRoles.eventId, role: eventRoles.role })
    .from(eventRoles)
    .where(eq(eventRoles.userId, user.id));
  return {
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    callsign: user.callsign,
    kind: user.kind,
    isAdmin: user.isAdmin && !setupNeeded,
    coordinatorEventIds: roles.filter((r) => r.role === 'coordinator').map((r) => r.eventId),
    organizerEventIds: roles.filter((r) => r.role === 'organizer').map((r) => r.eventId),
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
