import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { dbErrorMessage } from '../../test/helpers.ts';
import { getSettings, updateSettings } from '../modules/settings/settings.repository.ts';
import { closeDb, createDb, type Database } from './client.ts';
import { runMigrations } from './migrate.ts';

describe('database', () => {
  let db: Database;

  beforeAll(() => {
    db = createDb(inject('databaseUrl'));
  });

  afterAll(async () => {
    await closeDb(db);
  });

  it('migrations can be run again safely', async () => {
    await expect(
      runMigrations({ ownerUrl: inject('ownerDatabaseUrl'), appRole: 'hamcomms_app' }),
    ).resolves.toBeUndefined();
  });

  it('TR-11.5 instances starting together take turns migrating', async () => {
    const ownerUrl = inject('ownerDatabaseUrl');
    await expect(
      Promise.all([
        runMigrations({ ownerUrl, appRole: 'hamcomms_app' }),
        runMigrations({ ownerUrl, appRole: 'hamcomms_app' }),
      ]),
    ).resolves.toHaveLength(2);
  });

  it('TR-4.11 creates the app role, then keeps its password in step', async () => {
    const ownerUrl = inject('ownerDatabaseUrl');
    const signInAs = async (password: string) => {
      const url = new URL(ownerUrl);
      url.username = 'hamcomms_extra';
      url.password = password;
      const other = createDb(url.toString(), { max: 1 });
      try {
        return (await other.execute(sql`SELECT current_user AS who`)).rows[0]?.who;
      } finally {
        await closeDb(other);
      }
    };
    const first = `it's a "quoted" pa$$word`;
    try {
      await runMigrations({ ownerUrl, appRole: 'hamcomms_extra', appPassword: first });
      expect(await signInAs(first)).toBe('hamcomms_extra');
      await runMigrations({ ownerUrl, appRole: 'hamcomms_extra', appPassword: 'rotated' });
      expect(await signInAs('rotated')).toBe('hamcomms_extra');
      expect(await dbErrorMessage(signInAs(first))).toMatch(/password authentication failed/);
    } finally {
      // The sample schema was rebuilt for the other role; give it back to the app's.
      await runMigrations({ ownerUrl, appRole: 'hamcomms_app' });
    }
  });

  it('TR-4.11 the app role cannot change the schema', async () => {
    expect(await dbErrorMessage(db.execute(sql`CREATE TABLE sneaky (id int)`))).toMatch(
      /permission denied/,
    );
    expect(await dbErrorMessage(db.execute(sql`DROP TABLE organization_settings`))).toMatch(
      /must be owner/,
    );
  });

  it('TR-4.11 the app role cannot read the migration history', async () => {
    expect(
      await dbErrorMessage(db.execute(sql`SELECT * FROM drizzle.__drizzle_migrations`)),
    ).toMatch(/permission denied/);
  });

  describe('organization settings (NFR-3.5)', () => {
    it('are created with defaults on first use', async () => {
      const settings = await getSettings(db);

      expect(settings.organizationName).toBe('HamComms');
      expect(settings.defaultTimeZone).toBe('UTC');
      expect(settings.tshirtSizes).toEqual(['XS', 'S', 'M', 'L', 'XL', '2XL', '3XL']);
      expect(settings.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7/); // UUID v7 (TR-4.4)
    });

    it('can be updated', async () => {
      const updated = await updateSettings(db, {
        organizationName: 'County ARES',
        defaultTimeZone: 'America/Denver',
      });

      expect(updated.organizationName).toBe('County ARES');
      expect((await getSettings(db)).defaultTimeZone).toBe('America/Denver');
    });

    it('always have exactly one row', async () => {
      await getSettings(db);
      const insertSecond = db.execute(
        sql`INSERT INTO organization_settings (id) VALUES (gen_random_uuid())`,
      );

      expect(await dbErrorMessage(insertSecond)).toMatch(/unique constraint/);
    });

    it('reject out-of-range values', async () => {
      expect(await dbErrorMessage(updateSettings(db, { invitationExpiryDays: 0 }))).toMatch(
        /organization_settings_invitation_expiry/,
      );
    });
  });
});
