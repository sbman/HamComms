import { eq } from 'drizzle-orm';
import type { Database } from '../../db/client.ts';
import { organizationSettings, type OrganizationSettings } from '../../db/schema/index.ts';

export type SettingsUpdate = Partial<
  Pick<
    OrganizationSettings,
    | 'organizationName'
    | 'defaultTimeZone'
    | 'tshirtSizes'
    | 'invitationExpiryDays'
    | 'sessionInactivityMinutes'
    | 'reportEditDays'
    | 'eventInvitationsPerWeek'
    | 'inviteMinAccountDays'
    | 'memberInvitationsPerWeek'
    | 'licenceCheckEnabled'
    | 'voucherResponseDays'
    | 'requestRetryDays'
    | 'requestRetentionDays'
    | 'archiveAfterMonths'
    | 'removeAfterYears'
    | 'dormantAfterYears'
    | 'auditKeepYears'
    | 'retentionNoticeDays'
    | 'donationUrl'
    | 'limitDatabaseGb'
    | 'limitStorageGb'
    | 'limitEmailsPerMonth'
    | 'limitClassAOps'
    | 'limitClassBOps'
    | 'usageWarnPercent'
    | 'logoKey'
    | 'logoContentType'
  >
>;

/** Returns the organization settings, creating the row with defaults on first use. */
export async function getSettings(db: Database): Promise<OrganizationSettings> {
  const [existing] = await db.select().from(organizationSettings).limit(1);
  if (existing) return existing;

  await db.insert(organizationSettings).values({}).onConflictDoNothing();
  const [created] = await db.select().from(organizationSettings).limit(1);
  if (!created) throw new Error('Organization settings row could not be created.');
  return created;
}

const CACHE_MS = 60_000;
let cached: { value: OrganizationSettings; at: number } | undefined;

/** Settings read on every request (e.g. the session timeout), cached for a minute. */
export async function getSettingsCached(db: Database): Promise<OrganizationSettings> {
  if (cached && Date.now() - cached.at < CACHE_MS) return cached.value;
  const value = await getSettings(db);
  cached = { value, at: Date.now() };
  return value;
}

export async function updateSettings(
  db: Database,
  changes: SettingsUpdate,
): Promise<OrganizationSettings> {
  cached = undefined;
  const current = await getSettings(db);
  const [updated] = await db
    .update(organizationSettings)
    .set(changes)
    .where(eq(organizationSettings.id, current.id))
    .returning();
  if (!updated) throw new Error('Organization settings row disappeared during update.');
  return updated;
}
