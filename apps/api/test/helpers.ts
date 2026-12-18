import type { LicenceSource } from '../src/licences/licences.ts';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { eq, sql } from 'drizzle-orm';
import type { LightMyRequestResponse } from 'fastify';
import { inject } from 'vitest';
import { buildApp, type App } from '../src/app.ts';
import { hashPassword, noBreachCheck, type BreachCheck } from '../src/auth/passwords.ts';
import { newTotpSecret } from '../src/auth/mfa.ts';
import { createSession, CSRF_COOKIE, SESSION_COOKIE } from '../src/auth/sessions.ts';
import { currentAgreement } from '../src/auth/standing.ts';
import { loadConfig, type Config } from '../src/config.ts';
import { closeDb, createDb, type Database } from '../src/db/client.ts';
import {
  agreementAcceptances,
  eventRoles,
  eventTypes,
  events,
  stations,
  users,
  type User,
} from '../src/db/schema/index.ts';
import { SAMPLE_SCHEMA } from '../src/db/sample-data.ts';
import type { EmailMessage } from '../src/email/mailer.ts';
import type { ErrorReporter } from '../src/lib/error-tracking.ts';
import { noGeocoder, type Geocoder } from '../src/places/geocoder.ts';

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
const testStorageDir = () => (storageDir ??= mkdtempSync(path.join(tmpdir(), 'hamcomms-test-')));

/** A valid configuration for tests, pointing at the test database. */
export function testConfig(overrides: Record<string, string> = {}): Config {
  return loadConfig({
    NODE_ENV: 'test',
    APP_URL: 'http://localhost:5173',
    DATABASE_URL: inject('databaseUrl'),
    SMTP_HOST: '127.0.0.1',
    SMTP_PORT: '1025',
    SMTP_FROM: 'HamComms <no-reply@hamcomms.test>',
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

/** Each test app's database, so `signIn` can finish a two-step sign-in. */
const databases = new WeakMap<App, Database>();

/** An app wired to the test database, recording emails instead of sending them. */
export async function createTestApp(
  options: {
    config?: Record<string, string>;
    breachCheck?: BreachCheck;
    errorReporter?: ErrorReporter;
    /** Place lookups; by default turned off, so tests never call Nominatim. */
    geocoder?: Geocoder;
    /** U.S. licence lookups; by default none, so requests never reach callook.info. */
    licenceSources?: LicenceSource[];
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
    geocoder: options.geocoder ?? noGeocoder,
    licenceSources: options.licenceSources ?? [],
    ...(options.errorReporter ? { errorReporter: options.errorReporter } : {}),
  });
  await app.ready();
  databases.set(app, db);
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
    sql`TRUNCATE users, sessions, event_roles, event_requests, request_stations, request_gear, assignments, reports, history_entries, audit_log, invitations, invitation_events, password_reset_tokens, events, event_contacts, event_frequencies, stations, station_gear, files, organization_settings, gear_items, gear_categories, agreements, agreement_acceptances, event_transfers, event_types, event_invitations, geocode_cache, service_throttle, groups, group_members, club_applications, invitation_requests, callsign_changes, member_reports, request_form_uses, email_month_counts, usage_warnings CASCADE`,
  );
  // Restore the gear categories, agreement and event types the migrations install.
  for (const file of MIGRATION_SEEDS) {
    await owner.execute(
      sql.raw(readFileSync(file, 'utf8').replaceAll('--> statement-breakpoint', '')),
    );
  }
  await closeDb(owner);
}

const MIGRATION_SEEDS = [
  '0001_seed_gear_categories.sql',
  '0003_seed_event_admin_agreement.sql',
  '0005_seed_event_types.sql',
  '0010_seed_terms_of_use.sql',
  '0014_seed_privacy_policy.sql',
].map((name) => path.resolve(import.meta.dirname, '../drizzle', name));

export const TEST_PASSWORD = 'correct-horse-battery';

let userCounter = 0;

/**
 * Creates an account directly in the database. Administrators and Event
 * Administrators get an authenticator app (their rights need one, TR-5.20)
 * unless `secondFactor` is false, and Event Administrators accept the
 * current agreement unless `agreement` is false.
 */
export async function createUser(
  db: Database,
  overrides: Partial<typeof users.$inferInsert> & {
    password?: string;
    secondFactor?: boolean;
    agreement?: boolean;
    /** Accept the current terms of use (default true). */
    terms?: boolean;
  } = {},
): Promise<User> {
  userCounter += 1;
  const { password = TEST_PASSWORD, secondFactor, agreement, terms, ...fields } = overrides;
  const kind = fields.kind ?? 'operator';
  const needsRoleSetup = fields.isAdmin === true || fields.isEventAdmin === true;
  if (secondFactor ?? needsRoleSetup) {
    fields.totpSecret ??= newTotpSecret();
    fields.totpEnabledAt ??= new Date();
  }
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
  if (user.isEventAdmin && agreement !== false) await acceptAgreement(db, user.id);
  // FR-21.2: members have accepted the current terms of use unless a test says otherwise.
  if (terms !== false) {
    const current = await currentAgreement(db, 'terms');
    if (current)
      await db
        .insert(agreementAcceptances)
        .values({ userId: user.id, agreementId: current.id })
        .onConflictDoNothing();
  }
  return user;
}

/** Records that someone accepted the current Event Administrator agreement. */
export async function acceptAgreement(db: Database, userId: string) {
  const current = await currentAgreement(db);
  if (!current) throw new Error('No agreement installed.');
  await db
    .insert(agreementAcceptances)
    .values({ userId, agreementId: current.id })
    .onConflictDoNothing();
}

/** The "Other" event type, installed with a fixed id by migration 0005. */
export const OTHER_EVENT_TYPE = '170ad5eb-ec71-4bc0-aedb-f03c992722aa';

/** An event type's id by name (FR-4.13), e.g. 'Foot race'. */
export async function eventTypeId(db: Database, name = 'Other'): Promise<string> {
  const [type] = await db.select().from(eventTypes).where(eq(eventTypes.name, name));
  if (!type) throw new Error(`No event type "${name}".`);
  return type.id;
}

/**
 * A Planned, Public event of type Other, owned by `ownerId`, or by a new Event
 * Administrator when omitted (an event without an owner is read-only,
 * FR-1.17; pass null for one).
 */
export async function createEvent(
  db: Database,
  name = 'Test Event',
  ownerId?: string | null,
  overrides: Partial<typeof events.$inferInsert> = {},
) {
  if (ownerId === undefined) ownerId = (await createUser(db, { isEventAdmin: true })).id;
  const [event] = await db
    .insert(events)
    .values({
      name,
      startDate: '2027-06-14',
      endDate: '2027-06-14',
      timeZone: 'America/Denver',
      status: 'planned',
      eventTypeId: await eventTypeId(db),
      ownerId,
      ...overrides,
    })
    .returning();
  if (!event) throw new Error('Event was not created.');
  return event;
}

/** A station on an event, open 06:00–14:00 event time on the event's first day. */
export async function createStation(
  db: Database,
  eventId: string,
  overrides: Partial<typeof stations.$inferInsert> = {},
) {
  const [station] = await db
    .insert(stations)
    .values({
      eventId,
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

export async function giveEventRole(
  db: Database,
  userId: string,
  eventId: string,
  role: 'coordinator' | 'organizer',
) {
  await db.insert(eventRoles).values({ userId, eventId, role });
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

/**
 * Signs in through the real login endpoint. When the account has two-step
 * sign-in, the second step is skipped by starting the session directly (the
 * two-step tests use the real endpoints).
 */
export async function signIn(app: App, email: string, password = TEST_PASSWORD): Promise<SignedIn> {
  const res = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    payload: { email, password },
  });
  if (res.statusCode !== 200) throw new Error(`Sign-in failed: ${res.statusCode} ${res.body}`);
  let cookies = cookiesFrom(res);
  if (res.json<{ mfaChallenge?: string }>().mfaChallenge) {
    const db = databases.get(app);
    if (!db) throw new Error('Two-step sign-in needs an app from createTestApp.');
    const [user] = await db
      .select()
      .from(users)
      .where(sql`lower(${users.email}) = ${email.toLowerCase()}`);
    const session = await createSession(db, user!.id, { maxAgeDays: 1 });
    cookies = { [SESSION_COOKIE]: session.token, [CSRF_COOKIE]: session.csrfToken };
  }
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
