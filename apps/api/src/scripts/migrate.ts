// `pnpm db:migrate`: apply database migrations as the database owner.
import { loadConfig, loadDotEnv } from '../config.ts';
import { runMigrations } from '../db/migrate.ts';

loadDotEnv();
const config = loadConfig();

await runMigrations({
  ownerUrl: config.MIGRATION_DATABASE_URL ?? config.DATABASE_URL,
  appRole: config.DATABASE_APP_ROLE,
});
console.log('Database is up to date.');
