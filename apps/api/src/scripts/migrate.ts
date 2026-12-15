// `pnpm db:migrate`: apply database migrations as the database owner.
import { loadConfig, loadDotEnv } from '../config.ts';
import { runMigrations } from '../db/migrate.ts';

loadDotEnv();
const config = loadConfig();

/** The app role's password, when DATABASE_URL signs in as that role. */
function appPassword(): string | undefined {
  if (!config.MIGRATION_DATABASE_URL || !config.DATABASE_APP_ROLE) return undefined;
  if (config.DATABASE_APP_PASSWORD) return config.DATABASE_APP_PASSWORD;
  const url = new URL(config.DATABASE_URL);
  return decodeURIComponent(url.username) === config.DATABASE_APP_ROLE
    ? decodeURIComponent(url.password) || undefined
    : undefined;
}

await runMigrations({
  ownerUrl: config.MIGRATION_DATABASE_URL ?? config.DATABASE_URL,
  appRole: config.DATABASE_APP_ROLE,
  appPassword: appPassword(),
  log: console.log,
});
console.log('Database is up to date.');
