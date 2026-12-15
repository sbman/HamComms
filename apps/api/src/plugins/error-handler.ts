import type { FastifyError, FastifyInstance } from 'fastify';
import { hasZodFastifySchemaValidationErrors } from 'fastify-type-provider-zod';
import { noErrorReporter, type ErrorReporter } from '../lib/error-tracking.ts';
import { AppError, type ErrorResponse } from '../lib/errors.ts';

function body(code: string, message: string, fields?: Record<string, string>): ErrorResponse {
  return { error: fields ? { code, message, fields } : { code, message } };
}

/**
 * Converts every error into the standard JSON error format (TR-3.5).
 * Unexpected errors are logged in full but reported to the client only as a
 * generic message, so stack traces and internals never leak.
 */
export function registerErrorHandler(
  app: FastifyInstance,
  reporter: ErrorReporter = noErrorReporter,
): void {
  app.setErrorHandler((err: FastifyError, request, reply) => {
    if (hasZodFastifySchemaValidationErrors(err)) {
      const fields: Record<string, string> = {};
      for (const issue of err.validation) {
        const key = issue.instancePath.replace(/^\//, '').replaceAll('/', '.') || '(root)';
        fields[key] ??= issue.message ?? 'Invalid value.';
      }
      return reply
        .status(400)
        .send(body('VALIDATION_ERROR', 'Some values are missing or invalid.', fields));
    }

    if (err instanceof AppError) {
      return reply.status(err.statusCode).send(body(err.code, err.message, err.fields));
    }

    // Fastify's own client errors (malformed JSON, payload too large, etc.).
    const status = err.statusCode ?? 500;
    if (status >= 400 && status < 500) {
      return reply.status(status).send(body(err.code ?? 'BAD_REQUEST', err.message));
    }

    request.log.error({ err }, 'Unhandled error');
    reporter.capture(err, { method: request.method, url: request.url.split('?')[0] });
    return reply.status(500).send(body('INTERNAL_ERROR', 'Something went wrong on our side.'));
  });

  app.setNotFoundHandler((request, reply) => {
    reply
      .status(404)
      .send(body('NOT_FOUND', `No route for ${request.method} ${request.url.split('?')[0]}.`));
  });
}
