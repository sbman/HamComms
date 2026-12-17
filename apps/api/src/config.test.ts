import { describe, expect, it } from 'vitest';
import { ConfigError, loadConfig } from './config.ts';

const validEnv = {
  APP_URL: 'http://localhost:5173',
  DATABASE_URL: 'postgres://app:pw@localhost:5432/hamcomms',
  SMTP_HOST: 'localhost',
  SMTP_PORT: '1025',
  SMTP_FROM: 'HamComms <no-reply@example.org>',
};

describe('loadConfig', () => {
  it('applies defaults to a minimal valid environment', () => {
    const config = loadConfig(validEnv);

    expect(config.NODE_ENV).toBe('development');
    expect(config.API_PORT).toBe(3000);
    expect(config.SMTP_PORT).toBe(1025);
    expect(config.SMTP_SECURE).toBe(false);
    expect(config.STORAGE_DRIVER).toBe('local');
  });

  it('TR-11.6 refuses to start when required settings are missing, naming each one', () => {
    const attempt = () => loadConfig({ APP_URL: 'http://localhost:5173' });

    expect(attempt).toThrow(ConfigError);
    expect(attempt).toThrow(/DATABASE_URL/);
    expect(attempt).toThrow(/SMTP_HOST/);
  });

  it('treats empty values as unset', () => {
    const config = loadConfig({ ...validEnv, SMTP_USER: '', LOG_LEVEL: '' });

    expect(config.SMTP_USER).toBeUndefined();
    expect(config.LOG_LEVEL).toBe('info');
  });

  it('rejects an unsafe database role name', () => {
    expect(() => loadConfig({ ...validEnv, DATABASE_APP_ROLE: 'app; DROP TABLE x' })).toThrow(
      /DATABASE_APP_ROLE/,
    );
  });

  it('TR-11.3 builds the app connection from the owner connection and the app role password', () => {
    const { DATABASE_URL: _omit, ...rest } = validEnv;
    const config = loadConfig({
      ...rest,
      MIGRATION_DATABASE_URL: 'postgres://owner:secret@db.internal:5432/hamcomms?sslmode=require',
      DATABASE_APP_ROLE: 'hamcomms_app',
      DATABASE_APP_PASSWORD: 'a/b+c=',
    });
    const url = new URL(config.DATABASE_URL);
    expect(url.username).toBe('hamcomms_app');
    expect(decodeURIComponent(url.password)).toBe('a/b+c=');
    expect(url.host).toBe('db.internal:5432');
    expect(url.search).toBe('?sslmode=require');
  });

  it('TR-7.1 requires every S3 setting when S3 storage or backups are chosen', () => {
    const attempt = () => loadConfig({ ...validEnv, STORAGE_DRIVER: 's3', BACKUP_DRIVER: 's3' });
    expect(attempt).toThrow(/S3_BUCKET/);
    expect(attempt).toThrow(/BACKUP_S3_SECRET_ACCESS_KEY/);
  });
});
