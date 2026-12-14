import { AsyncLocalStorage } from 'node:async_hooks';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import * as schema from './schema/index.ts';

export type Database = NodePgDatabase<typeof schema> & { $client: pg.Pool };

/** The database, or a transaction on it. */
export type DbOrTx = Database | Parameters<Parameters<Database['transaction']>[0]>[0];

interface DbOptions {
  /** Schemas to search for tables, first match wins (e.g. the sample-data schema). */
  searchPath?: string[];
  max?: number;
}

export function createDb(connectionString: string, options: DbOptions = {}): Database {
  const searchPath = options.searchPath?.map((s) => {
    if (!/^[a-z_][a-z0-9_]*$/.test(s)) throw new Error(`Invalid schema name: ${s}`);
    return s;
  });
  const pool = new pg.Pool({
    connectionString,
    max: options.max ?? 10,
    ...(searchPath ? { options: `-c search_path=${searchPath.join(',')}` } : {}),
  });
  return drizzle({ client: pool, schema, casing: 'snake_case' });
}

export async function closeDb(db: Database): Promise<void> {
  await db.$client.end();
}

const current = new AsyncLocalStorage<Database>();

/** Runs `fn` (and everything it starts) against another database, e.g. the sample data (FR-1.13). */
export function runWithDatabase<T>(db: Database, fn: () => T): T {
  return current.run(db, fn);
}

/**
 * A database handle that normally is `db`, but inside `runWithDatabase` is the
 * database given there. Route modules receive this, so a role preview with
 * sample data reads the sample schema without any module knowing about it.
 */
export function switchableDb(db: Database): Database {
  return new Proxy(db, {
    get(target, prop) {
      const active = current.getStore() ?? target;
      const value: unknown = Reflect.get(active, prop, active);
      return typeof value === 'function'
        ? (value as (...a: unknown[]) => unknown).bind(active)
        : value;
    },
  });
}
