import { sql } from 'drizzle-orm';
import type { Database } from '../db/client.ts';
import { getSettings } from '../modules/settings/settings.repository.ts';

/**
 * TR-4.16, FR-16.3: removes audit entries older than the retention period
 * (FR-15.9). Needs the owner role: the application's role can't delete
 * audit rows (TR-4.10). Returns how many were removed.
 */
export async function purgeAudit(ownerDb: Database): Promise<number> {
  const { auditKeepYears } = await getSettings(ownerDb);
  const result = await ownerDb.execute(
    sql`DELETE FROM audit_log WHERE created_at < now() - make_interval(years => ${auditKeepYears})`,
  );
  return result.rowCount ?? 0;
}
