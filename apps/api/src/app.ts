import Fastify, { type FastifyInstance } from 'fastify';
import { APP_NAME } from '@raceorg/shared';

export function buildApp(): FastifyInstance {
  const app = Fastify({ logger: process.env.NODE_ENV !== 'test' });

  // Placeholder health check; Phase 1 adds the database status (TR-3.9).
  app.get('/api/health', async () => ({ status: 'ok', app: APP_NAME }));

  return app;
}
