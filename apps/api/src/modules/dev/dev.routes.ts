import { primaryRoleLabel } from '@hamcomms/shared';
import { and, asc, eq, isNull, like } from 'drizzle-orm';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { sessionResponseSchema } from '../../auth/auth.schemas.ts';
import { sessionUserFor, signIn } from '../../auth/auth.service.ts';
import { users } from '../../db/schema/index.ts';
import type { RouteDeps } from '../../lib/deps.ts';
import { errorResponseSchema, notFound } from '../../lib/errors.ts';

/** Seeded test users all use this email domain; the switcher only signs in as them. */
export const SEED_EMAIL_DOMAIN = 'hamcomms.test';

const seededUser = and(like(users.email, `%@${SEED_EMAIL_DOMAIN}`), isNull(users.deactivatedAt));

/**
 * Development role switcher (TR-12.4–12.7). Registered only when NODE_ENV is
 * development and DEV_ROLE_SWITCHER=true. Signing in here creates a normal
 * session, so every request still goes through the real permission checks.
 */
export const devRoutes: FastifyPluginAsyncZod<RouteDeps> = async (app, { db, config }) => {
  app.get(
    '/personas',
    {
      config: { access: 'public' },
      schema: {
        tags: ['dev'],
        summary: 'Seeded test users (development only)',
        response: {
          200: z.object({
            personas: z.array(
              z.object({
                id: z.string(),
                fullName: z.string(),
                callsign: z.string().nullable(),
                email: z.string(),
                roleLabel: z.string(),
              }),
            ),
          }),
        },
      },
    },
    async () => {
      const rows = await db.select().from(users).where(seededUser).orderBy(asc(users.email));
      const personas = await Promise.all(
        rows.map(async (user) => ({
          id: user.id,
          fullName: user.fullName,
          callsign: user.callsign,
          email: user.email,
          roleLabel: primaryRoleLabel(await sessionUserFor(db, user)),
        })),
      );
      return { personas };
    },
  );

  app.post(
    '/login-as',
    {
      config: { access: 'public' },
      schema: {
        tags: ['dev'],
        summary: 'Sign in as a seeded test user (development only)',
        body: z.object({ userId: z.uuid() }),
        response: { 200: sessionResponseSchema, 404: errorResponseSchema },
      },
    },
    async (request, reply) => {
      const [user] = await db
        .select()
        .from(users)
        .where(and(eq(users.id, request.body.userId), seededUser));
      if (!user) throw notFound('No seeded test user with that id.');
      return { user: await signIn(db, config, request, reply, user) };
    },
  );
};
