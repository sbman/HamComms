import type { BreachCheck } from '../auth/passwords.ts';
import type { Config } from '../config.ts';
import type { Database } from '../db/client.ts';
import type { EmailMessage } from '../email/mailer.ts';
import type { Geocoder } from '../places/geocoder.ts';
import type { FileStorage } from '../storage/storage.ts';

/** Dependencies passed to feature route plugins (see CLAUDE.md conventions). */
export interface RouteDeps {
  config: Config;
  db: Database;
  /** Queues an email for delivery; tests substitute a recorder. */
  sendEmail: (message: EmailMessage) => Promise<unknown>;
  breachCheck: BreachCheck;
  /** Uploaded files (TR-7.1). */
  storage: FileStorage;
  /** Place lookups (TR-13.6); tests substitute a fake. */
  geocoder: Geocoder;
  /** FR-18.4: decide a confirmed invitation request, from the job queue (inline in tests). */
  processInvitationRequest: (requestId: string) => Promise<unknown>;
  /** FR-7.16: check a changed callsign's licence, from the job queue (inline in tests). */
  checkCallsign: (changeId: string) => Promise<unknown>;
  /** TR-4.15: delete stored files through the job queue (at once in tests). */
  deleteStoredFiles: (keys: string[]) => Promise<unknown>;
}

/** Rate limit for login, reset and invitation endpoints (TR-5.7). */
export const authRateLimit = (config: Config) => ({
  max: config.AUTH_RATE_LIMIT_PER_MINUTE,
  timeWindow: '1 minute',
});
