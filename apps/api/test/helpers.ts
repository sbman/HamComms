import { inject } from 'vitest';
import { loadConfig, type Config } from '../src/config.ts';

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

/** A valid configuration for tests, pointing at the test database. */
export function testConfig(overrides: Record<string, string> = {}): Config {
  return loadConfig({
    NODE_ENV: 'test',
    APP_URL: 'http://localhost:5173',
    DATABASE_URL: inject('databaseUrl'),
    SMTP_HOST: '127.0.0.1',
    SMTP_PORT: '1025',
    SMTP_FROM: 'RaceOrg <no-reply@raceorg.test>',
    ...overrides,
  });
}
