// `pnpm db:seed`: development test data (TR-12.4). Safe to run repeatedly: it
// replaces the seeded users and sample event each time. Refuses to run in production.
import { eq, inArray, like, or } from 'drizzle-orm';
import { hashPassword } from '../auth/passwords.ts';
import { loadConfig, loadDotEnv } from '../config.ts';
import { closeDb, createDb } from '../db/client.ts';
import { files, invitations, events, users } from '../db/schema/index.ts';
import { insertSampleData, PAST_EVENT, SAMPLE_EVENT, SECOND_EVENT } from '../db/sample-data.ts';
import { SEED_EMAIL_DOMAIN } from '../modules/dev/dev.routes.ts';
import { createStorage } from '../storage/storage.ts';

/** Every seeded user signs in with this password (development only). */
export const SEED_PASSWORD = 'radio-check-one-two';
/** Email domain the browser tests use for the people they invite. */
const E2E_EMAIL_DOMAIN = 'e2e.hamcomms.test';

loadDotEnv();
const config = loadConfig();
if (config.NODE_ENV === 'production') {
  console.error('Refusing to seed test data in production.');
  process.exit(1);
}

const db = createDb(config.DATABASE_URL);

try {
  // Remove seeded users, and accounts and invitations left by the browser tests (E2E_EMAIL_DOMAIN).
  await db.delete(users).where(like(users.email, `%@${SEED_EMAIL_DOMAIN}`));
  await db.delete(users).where(like(users.email, `%@${E2E_EMAIL_DOMAIN}`));
  await db.delete(invitations).where(like(invitations.email, `%@${E2E_EMAIL_DOMAIN}`));
  // The sample events, and events the browser tests create (named "E2E …"), with their files.
  const replaced = or(
    inArray(events.name, [SAMPLE_EVENT, SECOND_EVENT, PAST_EVENT]),
    like(events.name, 'E2E %'),
  );
  const stored = await db
    .select({ key: files.storageKey })
    .from(files)
    .innerJoin(events, eq(events.id, files.eventId))
    .where(replaced);
  await db.delete(events).where(replaced);
  const storage = createStorage(config);
  for (const { key } of stored) await storage.delete(key);

  const created = await insertSampleData(db, {
    emailDomain: SEED_EMAIL_DOMAIN,
    passwordHash: await hashPassword(SEED_PASSWORD),
    eventDate: '2027-06-14',
    secondEventDate: '2027-09-18',
  });

  console.log(
    `Seeded ${created.length} test users and the "${SAMPLE_EVENT}", "${SECOND_EVENT}" and "${PAST_EVENT}" sample events.`,
  );
  console.log(`Sign in as any of them with password "${SEED_PASSWORD}":`);
  for (const u of created) console.log(`  ${u.email.padEnd(28)} ${u.fullName}`);
} finally {
  await closeDb(db);
}
