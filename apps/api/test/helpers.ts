import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { sql } from 'drizzle-orm';
import type { LightMyRequestResponse } from 'fastify';
import { inject } from 'vitest';
import { buildApp, type App } from '../src/app.ts';
import { hashPassword, noBreachCheck, type BreachCheck } from '../src/auth/passwords.ts';
import { CSRF_COOKIE, SESSION_COOKIE } from '../src/auth/sessions.ts';
import { loadConfig, type Config } from '../src/config.ts';
import { closeDb, createDb, type Database } from '../src/db/client.ts';
import { raceRoles, races, stations, users, type User } from '../src/db/schema/index.ts';
import { SAMPLE_SCHEMA } from '../src/db/sample-data.ts';
import type { EmailMessage } from '../src/email/mailer.ts';
import type { ErrorReporter } from '../src/lib/error-tracking.ts';

/**
 * Awaits a query that should fail and returns PostgreSQL's error message.
 * Drizzle wraps database errors in "Failed query: …" with the original as `cause`.
 */
export async function dbErrorMessage(query: PromiseLike<unknown>): Promise<string> {
  try {
    await query;
  } catch (err) {
    const cause = (err as { cause?: unknown }).cause;
    return cause instanceof Error ? cause.message : String(err);
  }
  throw new Error('Expected the query to fail, but it succeeded.');
}

let storageDir: string | undefined;
/** One temporary upload folder per test file. */
const testStorageDir = () => (storageDir ??= mkdtempSync(path.join(tmpdir(), 'raceorg-test-')));

/** A valid configuration for tests, pointing at the test database. */
export function testConfig(overrides: Record<string, string> = {}): Config {
  return loadConfig({
    NODE_ENV: 'test',
    APP_URL: 'http://localhost:5173',
    DATABASE_URL: inject('databaseUrl'),
    SMTP_HOST: '127.0.0.1',
    SMTP_PORT: '1025',
    SMTP_FROM: 'RaceOrg <no-reply@raceorg.test>',
    AUTH_RATE_LIMIT_PER_MINUTE: '1000',
    PASSWORD_BREACH_CHECK: 'false',
    STORAGE_LOCAL_PATH: testStorageDir(),
    ...overrides,
  });
}

export interface TestContext {
  app: App;
  db: Database;
  /** The role preview's sample data. */
  sampleDb: Database;
  /** Every email the app tried to send, newest last. */
  emails: EmailMessage[];
  close: () => Promise<void>;
}

/** An app wired to the test database, recording emails instead of sending them. */
export async function createTestApp(
  options: {
    config?: Record<string, string>;
    breachCheck?: BreachCheck;
    errorReporter?: ErrorReporter;
  } = {},
): Promise<TestContext> {
  const config = testConfig(options.config);
  const db = createDb(config.DATABASE_URL);
  const sampleDb = createDb(config.DATABASE_URL, { searchPath: [SAMPLE_SCHEMA, 'public'], max: 2 });
  const emails: EmailMessage[] = [];
  const app = await buildApp({
    config,
    db,
    sampleDb,
    sendEmail: async (message) => void emails.push(message),
    breachCheck: options.breachCheck ?? noBreachCheck,
    ...(options.errorReporter ? { errorReporter: options.errorReporter } : {}),
  });
  await app.ready();
  return {
    app,
    db,
    sampleDb,
    emails,
    close: async () => {
      await app.close();
      await closeDb(db);
      await closeDb(sampleDb);
    },
  };
}

/** Empties the tables tests write to. Uses the owner role, which may TRUNCATE. */
export async function resetDatabase(): Promise<void> {
  const owner = createDb(inject('ownerDatabaseUrl'));
  await owner.execute(
    sql`TRUNCATE users, sessions, race_roles, race_requests, request_stations, request_gear, assignments, reports, history_entries, audit_log, invitations, invitation_races, password_reset_tokens, races, race_contacts, race_frequencies, stations, station_gear, files, organization_settings, gear_items, gear_categories CASCADE`,
  );
  // Restore the default gear categories the migrations install.
  for (const file of GEAR_CATEGORY_SEEDS) {
    await owner.execute(
      sql.raw(readFileSync(file, 'utf8').replaceAll('--> statement-breakpoint', '')),
    );
  }
  await closeDb(owner);
}

const GEAR_CATEGORY_SEEDS = ['0003_seed_gear_categories.sql', '0005_gmrs_and_first_aid.sql'].map(
  (name) => path.resolve(import.meta.dirname, '../drizzle', name),
);

export const TEST_PASSWORD = 'correct-horse-battery';

let userCounter = 0;

/** Creates an account directly in the database. */
export async function createUser(
  db: Database,
  overrides: Partial<typeof users.$inferInsert> & { password?: string } = {},
): Promise<User> {
  userCounter += 1;
  const { password = TEST_PASSWORD, ...fields } = overrides;
  const kind = fields.kind ?? 'operator';
  const [user] = await db
    .insert(users)
    .values({
      email: `user${userCounter}@example.org`,
      passwordHash: await hashPassword(password),
      kind,
      fullName: `Test User ${userCounter}`,
      callsign: kind === 'operator' ? `N${userCounter}TST` : null,
      ...fields,
    })
    .returning();
  if (!user) throw new Error('User was not created.');
  return user;
}

export async function createRace(db: Database, name = 'Test Race') {
  const [race] = await db
    .insert(races)
    .values({ name, startDate: '2027-06-14', endDate: '2027-06-14', timeZone: 'America/Denver' })
    .returning();
  if (!race) throw new Error('Race was not created.');
  return race;
}

/** A station on a race, open 06:00–14:00 race time on the race's first day. */
export async function createStation(
  db: Database,
  raceId: string,
  overrides: Partial<typeof stations.$inferInsert> = {},
) {
  const [station] = await db
    .insert(stations)
    .values({
      raceId,
      number: 1,
      name: 'Ridge Top',
      opensAt: new Date('2027-06-14T12:00:00Z'),
      closesAt: new Date('2027-06-14T20:00:00Z'),
      slots: 2,
      ...overrides,
    })
    .returning();
  if (!station) throw new Error('Station was not created.');
  return station;
}

export async function giveRaceRole(
  db: Database,
  userId: string,
  raceId: string,
  role: 'coordinator' | 'organizer',
) {
  await db.insert(raceRoles).values({ userId, raceId, role });
}

/** Cookies set by a response, as name → value. */
export function cookiesFrom(res: LightMyRequestResponse): Record<string, string> {
  return Object.fromEntries(res.cookies.map((c) => [c.name, c.value]));
}

export interface SignedIn {
  /** Headers to send with requests as this user, including the CSRF token. */
  headers: { cookie: string; 'x-csrf-token': string };
  res: LightMyRequestResponse;
}

/** Signs in through the real login endpoint. */
export async function signIn(app: App, email: string, password = TEST_PASSWORD): Promise<SignedIn> {
  const res = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    payload: { email, password },
  });
  if (res.statusCode !== 200) throw new Error(`Sign-in failed: ${res.statusCode} ${res.body}`);
  const cookies = cookiesFrom(res);
  return {
    res,
    headers: {
      cookie: `${SESSION_COOKIE}=${cookies[SESSION_COOKIE]}; ${CSRF_COOKIE}=${cookies[CSRF_COOKIE]}`,
      'x-csrf-token': cookies[CSRF_COOKIE] ?? '',
    },
  };
}

/** Extracts the token from the link in an emailed message. */
export function tokenFromEmail(email: EmailMessage | undefined): string {
  const match = email?.text.match(/token=([A-Za-z0-9_-]+)/);
  if (!match?.[1]) throw new Error('No token link found in the email.');
  return match[1];
}
