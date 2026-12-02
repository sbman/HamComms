import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import pg from 'pg';
import type { TestProject } from 'vitest/node';
import { runMigrations } from '../src/db/migrate.ts';

declare module 'vitest' {
  export interface ProvidedContext {
    /** Connection string for the restricted app role, as the server uses. */
    databaseUrl: string;
    /** Connection string for the database owner (migration role). */
    ownerDatabaseUrl: string;
  }
}

const APP_ROLE = 'raceorg_app';
const APP_PASSWORD = 'test';

let container: StartedPostgreSqlContainer | undefined;

/**
 * Starts a real PostgreSQL in Docker for the test run (TR-10.1), migrates it
 * the same way production is migrated, and hands tests a connection as the
 * restricted app role so missing privileges show up in tests.
 */
export async function setup(project: TestProject): Promise<void> {
  container = await new PostgreSqlContainer('postgres:18.7-alpine')
    .withDatabase('raceorg_test')
    .withUsername('raceorg')
    .withPassword('test')
    .start();

  const ownerUrl = container.getConnectionUri();
  const client = new pg.Client({ connectionString: ownerUrl });
  await client.connect();
  await client.query(`CREATE ROLE ${APP_ROLE} LOGIN PASSWORD '${APP_PASSWORD}'`);
  await client.end();

  await runMigrations({ ownerUrl, appRole: APP_ROLE });

  const appUrl = new URL(ownerUrl);
  appUrl.username = APP_ROLE;
  appUrl.password = APP_PASSWORD;

  project.provide('databaseUrl', appUrl.toString());
  project.provide('ownerDatabaseUrl', ownerUrl);
}

export async function teardown(): Promise<void> {
  await container?.stop();
}
