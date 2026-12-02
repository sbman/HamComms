import { describe, expect, it } from 'vitest';
import { ConfigError, loadConfig } from './config.ts';

const validEnv = {
  APP_URL: 'http://localhost:5173',
  DATABASE_URL: 'postgres://app:pw@localhost:5432/raceorg',
  SMTP_HOST: 'localhost',
  SMTP_PORT: '1025',
  SMTP_FROM: 'RaceOrg <no-reply@example.org>',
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
});
