import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import type { FastifyInstance } from 'fastify';
import { jsonSchemaTransform } from 'fastify-type-provider-zod';

/**
 * Builds an OpenAPI description from the route schemas (TR-3.4). Outside
 * production it is browsable at /api/docs, with the raw JSON at /api/docs/json.
 */
export async function registerOpenApi(app: FastifyInstance, showDocs: boolean): Promise<void> {
  await app.register(swagger, {
    openapi: {
      info: {
        title: 'HamComms API',
        description: 'API for the HamComms volunteer radio operator coordination platform.',
        version: '1',
      },
    },
    transform: jsonSchemaTransform,
  });

  if (showDocs) {
    await app.register(swaggerUi, { routePrefix: '/api/docs', staticCSP: true });
  }
}
