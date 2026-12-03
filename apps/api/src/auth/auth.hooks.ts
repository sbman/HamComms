import cookie from '@fastify/cookie';
import { eq } from 'drizzle-orm';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Database } from '../db/client.ts';
import { assignments, raceRoles, sessions, users } from '../db/schema/index.ts';
import { AppError } from '../lib/errors.ts';
import { getSettingsCached } from '../modules/settings/settings.repository.ts';
import type { Actor } from './permissions.ts';
import { clearSessionCookies, CSRF_HEADER, deleteSession, SESSION_COOKIE } from './sessions.ts';
import { hashToken, safeEqual } from './tokens.ts';

/**
 * Who may call a route (TR-5.10). Every route under /api/v1 and /api/dev must
 * declare one in `config.access`; finer checks use `can` in the handler.
 */
export type Access = 'public' | 'authenticated' | 'admin';

declare module 'fastify' {
  interface FastifyRequest {
    /** The signed-in user, or null. */
    actor: Actor | null;
  }
  interface FastifyContextConfig {
    access?: Access;
  }
}

const TOUCH_INTERVAL_MS = 60_000;
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

export const unauthenticated = () =>
  new AppError(401, 'UNAUTHENTICATED', 'Please sign in to continue.');

/** Finds the session for a cookie value, enforcing inactivity and absolute timeouts (TR-5.2). */
async function loadActor(db: Database, token: string): Promise<Actor | null> {
  const sessionId = hashToken(token);
  const [row] = await db
    .select({ session: sessions, user: users })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(eq(sessions.id, sessionId));
  if (!row) return null;

  const { session, user } = row;
  const now = Date.now();
  const { sessionInactivityMinutes } = await getSettingsCached(db);
  const idleTooLong = now - session.lastSeenAt.getTime() > sessionInactivityMinutes * 60_000;
  const disabled = user.deactivatedAt !== null || user.archivedAt !== null;
  if (idleTooLong || session.expiresAt.getTime() <= now || disabled) {
    await deleteSession(db, sessionId);
    return null;
  }

  if (now - session.lastSeenAt.getTime() > TOUCH_INTERVAL_MS) {
    await db
      .update(sessions)
      .set({ lastSeenAt: new Date(now) })
      .where(eq(sessions.id, sessionId));
  }

  const roles = await db
    .select({ raceId: raceRoles.raceId, role: raceRoles.role })
    .from(raceRoles)
    .where(eq(raceRoles.userId, user.id));
  const assigned = await db
    .selectDistinct({ raceId: assignments.raceId })
    .from(assignments)
    .where(eq(assignments.userId, user.id));

  return {
    userId: user.id,
    sessionId,
    csrfToken: session.csrfToken,
    email: user.email,
    fullName: user.fullName,
    callsign: user.callsign,
    kind: user.kind,
    isAdmin: user.isAdmin,
    contactSharing: user.contactSharing,
    themePreference: user.themePreference,
    coordinatorRaceIds: new Set(roles.filter((r) => r.role === 'coordinator').map((r) => r.raceId)),
    organizerRaceIds: new Set(roles.filter((r) => r.role === 'organizer').map((r) => r.raceId)),
    assignedRaceIds: assigned.map((a) => a.raceId),
  };
}

/** Narrows `request.actor` inside handlers of routes declared 'authenticated' or 'admin'. */
export function requireActor(request: FastifyRequest): Actor {
  if (!request.actor) throw unauthenticated();
  return request.actor;
}

/**
 * Session cookies, route access enforcement and CSRF protection. Register
 * before any routes.
 */
export async function registerAuth(app: FastifyInstance, { db }: { db: Database }) {
  await app.register(cookie);
  app.decorateRequest('actor', null);

  // TR-5.10: refuse to start if an API route doesn't declare who may call it.
  app.addHook('onRoute', (route) => {
    const isApi = route.url.startsWith('/api/v1') || route.url.startsWith('/api/dev');
    if (isApi && !route.config?.access) {
      throw new Error(
        `Route ${String(route.method)} ${route.url} must declare config.access (TR-5.10)`,
      );
    }
  });

  app.addHook('onRequest', async (request, reply) => {
    const token = request.cookies[SESSION_COOKIE];
    if (!token) return;
    request.actor = await loadActor(db, token);
    if (!request.actor) clearSessionCookies(reply);
  });

  app.addHook('preHandler', async (request) => {
    const access = request.routeOptions.config.access;
    if (!access || access === 'public') return;

    const actor = request.actor;
    if (!actor) throw unauthenticated();
    if (access === 'admin' && !actor.isAdmin) {
      throw new AppError(403, 'FORBIDDEN', 'Only Administrators can do that.');
    }

    // TR-5.13: state-changing requests must echo the session's CSRF token.
    if (!SAFE_METHODS.has(request.method)) {
      const sent = request.headers[CSRF_HEADER];
      if (typeof sent !== 'string' || !safeEqual(sent, actor.csrfToken)) {
        throw new AppError(
          403,
          'CSRF_TOKEN_INVALID',
          'Your session token is missing or out of date. Reload the page and try again.',
        );
      }
    }
  });
}
