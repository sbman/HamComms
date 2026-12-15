import { sql } from 'drizzle-orm';
import pg from 'pg';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { QUEUE_SCHEMA, startQueue, stopQueue } from '../jobs/queue.ts';
import { REPO_ROOT } from '../config.ts';
import { closeDb, createDb, type Database } from './client.ts';
import { buildSampleSchema, refreshSampleData, SAMPLE_SCHEMA } from './sample-data.ts';

// From the repository root, so it is the same in the source and the built bundle.
const MIGRATIONS_FOLDER = `${REPO_ROOT}/apps/api/drizzle`;

/** Held while migrating, so two instances starting together take turns (TR-11.5). */
const MIGRATION_LOCK = 4_726_310_001;

interface MigrateOptions {
  /** Connection string for the database owner (the migration role). */
  ownerUrl: string;
  /** The restricted role the app connects as; granted the privileges it needs. */
  appRole?: string | undefined;
  /**
   * The app role's password. When given, the role is created if it doesn't
   * exist yet, or its password updated if it does.
   */
  appPassword?: string | undefined;
  log?: (message: string) => void;
}

/**
 * Brings the database up to date: applies schema migrations, installs or
 * upgrades the job-queue tables, grants the app role its privileges, and
 * rebuilds the role preview's sample data (FR-1.13). Safe to run repeatedly.
 */
export async function runMigrations({
  ownerUrl,
  appRole,
  appPassword,
  log = () => {},
}: MigrateOptions): Promise<void> {
  const lock = new pg.Client({ connectionString: ownerUrl });
  await lock.connect();
  const db = createDb(ownerUrl);
  try {
    await lock.query('SELECT pg_advisory_lock($1)', [MIGRATION_LOCK]);
    if (appRole && appPassword) await ensureAppRole(db, appRole, appPassword, log);
    await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });

    const boss = await startQueue(ownerUrl, { install: true, supervise: false });
    await stopQueue(boss);

    if (appRole) await grantAppPrivileges(db, appRole);

    await buildSampleSchema(db, appRole);
    const sampleDb = createDb(ownerUrl, { searchPath: [SAMPLE_SCHEMA, 'public'], max: 1 });
    try {
      await refreshSampleData(sampleDb, { force: true });
    } finally {
      await closeDb(sampleDb);
    }
  } finally {
    await closeDb(db);
    // Ending the connection releases the lock.
    await lock.end();
  }
}

/**
 * Creates the restricted app role (TR-4.11), or keeps its password in step
 * with the app's DATABASE_URL. Needs an owner with CREATEROLE; where the host
 * doesn't allow that, create the role by hand (see Docs/Deployment.md).
 */
async function ensureAppRole(
  db: Database,
  role: string,
  password: string,
  log: (message: string) => void,
): Promise<void> {
  const found = await db.execute(sql`SELECT 1 FROM pg_roles WHERE rolname = ${role}`);
  const exists = found.rows.length > 0;
  // PostgreSQL quotes the name and password itself (%I, %L).
  const template = exists
    ? 'ALTER ROLE %I WITH LOGIN PASSWORD %L'
    : 'CREATE ROLE %I WITH LOGIN PASSWORD %L';
  const built = await db.execute<{ statement: string }>(
    sql`SELECT format(${template}, ${role}::text, ${password}::text) AS statement`,
  );
  try {
    await db.execute(sql.raw(built.rows[0]!.statement));
    if (!exists) log(`Created the database role ${role}.`);
  } catch (err) {
    const code = (err as { cause?: { code?: string } }).cause?.code;
    // Can't manage roles here; an existing role keeps working as it is.
    if (code === '42501' && exists) return;
    throw new Error(
      `Could not ${exists ? 'update' : 'create'} the database role ${role}. ` +
        'Create it by hand as described in Docs/Deployment.md.',
      { cause: err },
    );
  }
}

/**
 * Least-privilege grants for the app role (TR-4.11): read and write data in
 * the app's tables, but no schema changes and no access to the migration
 * history. The job queue manages its own tables, so it gets full use of its
 * schema.
 */
async function grantAppPrivileges(db: Database, role: string): Promise<void> {
  if (!/^[a-z_][a-z0-9_]*$/.test(role)) throw new Error(`Invalid role name: ${role}`);
  const r = sql.identifier(role);
  const q = sql.identifier(QUEUE_SCHEMA);

  await db.execute(sql`GRANT USAGE ON SCHEMA public TO ${r}`);
  await db.execute(sql`REVOKE CREATE ON SCHEMA public FROM ${r}`);
  await db.execute(
    sql`GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO ${r}`,
  );
  await db.execute(sql`GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO ${r}`);
  // TR-4.10: the audit log is append-only for the application.
  await db.execute(sql`REVOKE UPDATE, DELETE, TRUNCATE ON audit_log FROM ${r}`);

  await db.execute(sql`GRANT USAGE, CREATE ON SCHEMA ${q} TO ${r}`);
  await db.execute(sql`GRANT ALL ON ALL TABLES IN SCHEMA ${q} TO ${r}`);
  await db.execute(sql`GRANT ALL ON ALL SEQUENCES IN SCHEMA ${q} TO ${r}`);
  await db.execute(sql`GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA ${q} TO ${r}`);
}
