// `pnpm audit:purge` (`hamcomms purge-audit` in the image): removes audit
// entries older than the retention period (TR-4.16). Connects as the owner
// role (MIGRATION_DATABASE_URL), since the app's role can't delete them.
import { loadConfig, loadDotEnv } from '../config.ts';
import { closeDb, createDb } from '../db/client.ts';
import { purgeAudit } from '../lib/purge-audit.ts';

loadDotEnv();
const config = loadConfig();
const ownerUrl = config.MIGRATION_DATABASE_URL ?? config.DATABASE_URL;
const db = createDb(ownerUrl);
try {
  const removed = await purgeAudit(db);
  console.log(
    `Removed ${removed} audit ${removed === 1 ? 'entry' : 'entries'} past the retention period.`,
  );
} finally {
  await closeDb(db);
}
