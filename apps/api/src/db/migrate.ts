import path from 'node:path';
import { sql } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { QUEUE_SCHEMA, startQueue, stopQueue } from '../jobs/queue.ts';
import { closeDb, createDb, type Database } from './client.ts';
import { buildSampleSchema, refreshSampleData, SAMPLE_SCHEMA } from './sample-data.ts';

const MIGRATIONS_FOLDER = path.resolve(import.meta.dirname, '../../drizzle');

interface MigrateOptions {
  /** Connection string for the database owner (the migration role). */
  ownerUrl: string;
  /** The restricted role the app connects as; granted the privileges it needs. */
  appRole?: string | undefined;
}

/**
 * Brings the database up to date: applies schema migrations, installs or
 * upgrades the job-queue tables, grants the app role its privileges, and
 * rebuilds the role preview's sample data (FR-1.13). Safe to run repeatedly.
 */
export async function runMigrations({ ownerUrl, appRole }: MigrateOptions): Promise<void> {
  const db = createDb(ownerUrl);
  try {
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
