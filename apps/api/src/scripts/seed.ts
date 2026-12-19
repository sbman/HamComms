// `pnpm db:seed`: development test data (TR-12.4). Safe to run repeatedly: it
// replaces the seeded users and sample event each time. Refuses to run in production.
import { eq, inArray, isNull, like, or } from 'drizzle-orm';
import { hashRecoveryCode, sealSecret } from '../auth/mfa.ts';
import { hashPassword } from '../auth/passwords.ts';
import { loadConfig, loadDotEnv } from '../config.ts';
import { closeDb, createDb } from '../db/client.ts';
import {
  events,
  files,
  groups,
  helpers,
  invitationRequests,
  invitations,
  mfaRecoveryCodes,
  users,
} from '../db/schema/index.ts';
import { insertSampleData, SAMPLE_EVENT_NAMES, SAMPLE_GROUP_NAMES } from '../db/sample-data.ts';
import { SEED_EMAIL_DOMAIN } from '../modules/dev/dev.routes.ts';
import { createStorage } from '../storage/storage.ts';

/** Every seeded user signs in with this password (development only). */
export const SEED_PASSWORD = 'radio-check-one-two';
/**
 * Seeded accounts whose roles need two-step sign-in (FR-2.9) have an
 * authenticator app with this secret (add it to an app to sign in with the
 * form; the role switcher doesn't ask) and recovery codes `<name>-code-01` to
 * `<name>-code-40`, e.g. `admin-code-01`. Development only.
 */
export const SEED_TOTP_SECRET = 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP';
const SEED_TWO_STEP = ['admin', 'eventadmin1', 'eventadmin2'];
const SEED_RECOVERY_CODES = 40;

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
  await db
    .delete(invitations)
    .where(
      or(
        like(invitations.email, `%@${E2E_EMAIL_DOMAIN}`),
        like(invitations.email, `%@${SEED_EMAIL_DOMAIN}`),
      ),
    );
  // Seeded requests to join, and those the browser tests send.
  await db
    .delete(invitationRequests)
    .where(
      or(
        like(invitationRequests.email, `%@${SEED_EMAIL_DOMAIN}`),
        like(invitationRequests.email, `%@${E2E_EMAIL_DOMAIN}`),
      ),
    );
  // The sample events, and events the browser tests create (named "E2E …"), with their files.
  const replaced = or(inArray(events.name, SAMPLE_EVENT_NAMES), like(events.name, 'E2E %'));
  const stored = await db
    .select({ key: files.storageKey })
    .from(files)
    .innerJoin(events, eq(events.id, files.eventId))
    .where(replaced);
  await db.delete(events).where(replaced);
  // The sample groups, and groups the browser tests create (named "E2E …"), with
  // their helpers (FR-11.8), and helpers left without a group by earlier runs.
  const replacedGroups = or(inArray(groups.name, SAMPLE_GROUP_NAMES), like(groups.name, 'E2E %'));
  const groupIds = (await db.select({ id: groups.id }).from(groups).where(replacedGroups)).map(
    (g) => g.id,
  );
  await db
    .delete(helpers)
    .where(
      or(isNull(helpers.groupId), groupIds.length ? inArray(helpers.groupId, groupIds) : undefined),
    );
  await db.delete(groups).where(replacedGroups);
  const storage = createStorage(config);
  for (const { key } of stored) await storage.delete(key);

  const created = await insertSampleData(db, {
    emailDomain: SEED_EMAIL_DOMAIN,
    passwordHash: await hashPassword(SEED_PASSWORD),
    eventDate: '2027-06-14',
    secondEventDate: '2027-09-18',
  });

  for (const name of SEED_TWO_STEP) {
    const user = created.find((u) => u.email === `${name}@${SEED_EMAIL_DOMAIN}`);
    if (!user) continue;
    await db
      .update(users)
      .set({
        totpSecret: sealSecret(SEED_TOTP_SECRET, config.MFA_SECRET_KEY),
        totpEnabledAt: new Date(),
      })
      .where(eq(users.id, user.id));
    await db.insert(mfaRecoveryCodes).values(
      Array.from({ length: SEED_RECOVERY_CODES }, (_, i) => ({
        userId: user.id,
        codeHash: hashRecoveryCode(`${name}-code-${String(i + 1).padStart(2, '0')}`),
      })),
    );
  }

  console.log(
    `Seeded ${created.length} test users and the sample events: ${SAMPLE_EVENT_NAMES.join(', ')}.`,
  );
  console.log(`Sign in as any of them with password "${SEED_PASSWORD}":`);
  for (const u of created) console.log(`  ${u.email.padEnd(28)} ${u.fullName}`);
  console.log(
    `${SEED_TWO_STEP.join(', ')} use two-step sign-in: authenticator secret ${SEED_TOTP_SECRET}, or recovery codes such as admin-code-01 (the role switcher skips this).`,
  );
} finally {
  await closeDb(db);
}
