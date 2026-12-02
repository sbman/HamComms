import { existsSync } from 'node:fs';
import { defineConfig } from 'drizzle-kit';

// drizzle-kit runs from apps/api. It can't import src/config.ts (no import.meta
// support in its config loader), so load the repository's .env directly.
if (existsSync('../../.env')) process.loadEnvFile('../../.env');

// Used by `pnpm db:generate` (create a migration from schema changes) and
// `pnpm db:studio` (browse the database). Migrations are applied by `pnpm db:migrate`.
export default defineConfig({
  dialect: 'postgresql',
  schema: './src/db/schema/index.ts',
  out: './drizzle',
  casing: 'snake_case',
  dbCredentials: {
    url: process.env.MIGRATION_DATABASE_URL ?? process.env.DATABASE_URL ?? '',
  },
});
