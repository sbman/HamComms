import type { BreachCheck } from '../auth/passwords.ts';
import type { Config } from '../config.ts';
import type { Database } from '../db/client.ts';
import type { EmailMessage } from '../email/mailer.ts';

/** Dependencies passed to feature route plugins (see CLAUDE.md conventions). */
export interface RouteDeps {
  config: Config;
  db: Database;
  /** Queues an email for delivery; tests substitute a recorder. */
  sendEmail: (message: EmailMessage) => Promise<unknown>;
  breachCheck: BreachCheck;
}

/** Rate limit for login, reset and invitation endpoints (TR-5.7). */
export const authRateLimit = (config: Config) => ({
  max: config.AUTH_RATE_LIMIT_PER_MINUTE,
  timeWindow: '1 minute',
});
