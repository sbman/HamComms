import Fastify, { type FastifyBaseLogger } from 'fastify';
import {
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from 'fastify-type-provider-zod';
import type { Config } from './config.ts';
import type { Database } from './db/client.ts';
import type { Queue } from './jobs/queue.ts';
import { healthRoutes } from './modules/health/health.routes.ts';
import { registerErrorHandler } from './plugins/error-handler.ts';
import { registerOpenApi } from './plugins/openapi.ts';
import type { FileStorage } from './storage/storage.ts';

export interface AppDeps {
  config: Config;
  db: Database;
  /** Omit to disable logging, e.g. in tests. */
  logger?: FastifyBaseLogger;
  queue?: Queue;
  storage?: FileStorage;
}

export async function buildApp(deps: AppDeps) {
  const { config, db, logger } = deps;
  const app = Fastify(
    logger ? { loggerInstance: logger } : { logger: false },
  ).withTypeProvider<ZodTypeProvider>();

  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  registerErrorHandler(app);
  await registerOpenApi(app, config.NODE_ENV !== 'production');

  await app.register(healthRoutes, { db });

  // Versioned API (TR-1.5). Feature modules are registered here from Phase 3 on.
  await app.register(async () => {}, { prefix: '/api/v1' });

  return app;
}

export type App = Awaited<ReturnType<typeof buildApp>>;
