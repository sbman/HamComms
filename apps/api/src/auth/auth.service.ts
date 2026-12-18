import type { SessionUser } from '@hamcomms/shared';
import { eq } from 'drizzle-orm';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { Config } from '../config.ts';
import type { Database } from '../db/client.ts';
import { users, type User } from '../db/schema/index.ts';
import { toSessionUser } from './permissions.ts';
import { actorFor } from './preview.ts';
import { roleStanding } from './standing.ts';
import { createSession, setSessionCookies } from './sessions.ts';

/** The signed-in user as the web app sees it, with only the roles in effect (TR-5.20). */
export async function sessionUserFor(db: Database, user: User): Promise<SessionUser> {
  return toSessionUser(await actorFor(db, user, await roleStanding(db, user)));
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
    // FR-15.15: signing in keeps a dormant account open.
    .set({
      lastLoginAt: new Date(),
      failedLoginCount: 0,
      lockedUntil: null,
      closureNoticeSentAt: null,
    })
    .where(eq(users.id, user.id));
  return sessionUserFor(db, user);
}
