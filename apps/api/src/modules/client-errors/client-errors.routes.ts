import { clientErrorSchema } from '@hamcomms/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import type { ErrorReporter } from '../../lib/error-tracking.ts';

/**
 * The web app reports its unexpected errors here (TR-11.13), so they reach the
 * server log and error tracking without the browser contacting another site.
 */
export const clientErrorRoutes: FastifyPluginAsyncZod<{ reporter: ErrorReporter }> = async (
  app,
  { reporter },
) => {
  app.post(
    '/client-errors',
    {
      // Errors can happen signed out too; the rate limit stops floods.
      config: { access: 'public', rateLimit: { max: 10, timeWindow: '1 minute' } },
      schema: {
        tags: ['system'],
        summary: 'Report an unexpected error in the web app',
        body: clientErrorSchema,
      },
    },
    async (request, reply) => {
      const { name, message, stack, path } = request.body;
      const err = Object.assign(new Error(message), { name });
      err.stack = stack ?? `${name}: ${message}`;
      request.log.warn({ clientError: { name, message, path } }, 'Web app error');
      reporter.capture(err, {
        platform: 'javascript',
        url: path.split('?')[0],
        tags: { source: 'web' },
      });
      return reply.status(204).send();
    },
  );
};
