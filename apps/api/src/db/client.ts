import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import * as schema from './schema/index.ts';

export type Database = NodePgDatabase<typeof schema> & { $client: pg.Pool };

export function createDb(connectionString: string): Database {
  const pool = new pg.Pool({ connectionString, max: 10 });
  return drizzle({ client: pool, schema, casing: 'snake_case' });
}

export async function closeDb(db: Database): Promise<void> {
  await db.$client.end();
}
