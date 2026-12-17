import { sql } from 'drizzle-orm';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { APP_NAME } from '@hamcomms/shared';
import type { Database } from '../../db/client.ts';

const healthSchema = z.object({
  status: z.enum(['ok', 'degraded']),
  app: z.string(),
  database: z.enum(['ok', 'unavailable']),
});

/** Reports whether the API and its database are working, for uptime monitoring (TR-3.9). */
export const healthRoutes: FastifyPluginAsyncZod<{ db: Database }> = async (app, { db }) => {
  app.get(
    '/api/health',
    {
      schema: {
        tags: ['system'],
        summary: 'Service health',
        response: { 200: healthSchema, 503: healthSchema },
      },
    },
    async (request, reply) => {
      let database: 'ok' | 'unavailable' = 'ok';
      try {
        await db.execute(sql`select 1`);
      } catch (err) {
        request.log.warn({ err }, 'Health check: database unavailable');
        database = 'unavailable';
      }
      const status = database === 'ok' ? 'ok' : 'degraded';
      return reply.status(status === 'ok' ? 200 : 503).send({ status, app: APP_NAME, database });
    },
  );
};
