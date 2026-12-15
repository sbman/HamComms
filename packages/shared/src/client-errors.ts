import { z } from 'zod';

/** An unexpected error in the web app, reported to the server for error tracking (TR-11.13). */
export const clientErrorSchema = z.object({
  name: z.string().trim().max(100).default('Error'),
  message: z.string().trim().min(1).max(1000),
  stack: z.string().max(8000).optional(),
  /** The page's path, without its query string. */
  path: z.string().max(500),
});
export type ClientError = z.input<typeof clientErrorSchema>;
