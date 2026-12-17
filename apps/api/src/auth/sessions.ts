import { and, eq, ne } from 'drizzle-orm';
import type { FastifyReply } from 'fastify';
import type { Database, DbOrTx } from '../db/client.ts';
import { sessions } from '../db/schema/index.ts';
import { hashToken, randomToken } from './tokens.ts';

export const SESSION_COOKIE = 'hamcomms_session';
/** Readable by the web app, which echoes it in the x-csrf-token header (TR-5.13). */
export const CSRF_COOKIE = 'hamcomms_csrf';
export const CSRF_HEADER = 'x-csrf-token';

export interface NewSession {
  token: string;
  csrfToken: string;
  expiresAt: Date;
}

interface SessionMeta {
  maxAgeDays: number;
  ipAddress?: string | undefined;
  userAgent?: string | undefined;
}

/** Creates a session with a fresh random id, so ids can't be fixed in advance (TR-5.3). */
export async function createSession(
  db: Database,
  userId: string,
  { maxAgeDays, ipAddress, userAgent }: SessionMeta,
): Promise<NewSession> {
  const token = randomToken();
  const csrfToken = randomToken();
  const expiresAt = new Date(Date.now() + maxAgeDays * 24 * 60 * 60 * 1000);
  await db.insert(sessions).values({
    id: hashToken(token),
    userId,
    csrfToken,
    expiresAt,
    ipAddress: ipAddress ?? null,
    userAgent: userAgent?.slice(0, 500) ?? null,
  });
  return { token, csrfToken, expiresAt };
}

export async function deleteSession(db: Database, sessionId: string): Promise<void> {
  await db.delete(sessions).where(eq(sessions.id, sessionId));
}

/** Ends every session of a user, optionally keeping one (TR-5.2). */
export async function deleteUserSessions(
  db: DbOrTx,
  userId: string,
  exceptSessionId?: string,
): Promise<void> {
  await db
    .delete(sessions)
    .where(
      exceptSessionId
        ? and(eq(sessions.userId, userId), ne(sessions.id, exceptSessionId))
        : eq(sessions.userId, userId),
    );
}

export function setSessionCookies(reply: FastifyReply, session: NewSession, secure: boolean) {
  const common = { path: '/', sameSite: 'lax' as const, secure, expires: session.expiresAt };
  reply.setCookie(SESSION_COOKIE, session.token, { ...common, httpOnly: true });
  reply.setCookie(CSRF_COOKIE, session.csrfToken, { ...common, httpOnly: false });
}

export function clearSessionCookies(reply: FastifyReply) {
  reply.clearCookie(SESSION_COOKIE, { path: '/' });
  reply.clearCookie(CSRF_COOKIE, { path: '/' });
}
