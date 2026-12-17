import { Writable } from 'node:stream';
import { afterAll, describe, expect, it } from 'vitest';
import { testConfig } from '../../test/helpers.ts';
import { buildApp } from '../app.ts';
import { closeDb, createDb } from '../db/client.ts';
import { createLogger, redactUrl } from './logger.ts';

describe('logging (TR-11.11)', () => {
  const config = testConfig({ LOG_LEVEL: 'info' });
  const db = createDb(config.DATABASE_URL);
  afterAll(() => closeDb(db));

  it('redacts tokens in query strings', () => {
    expect(redactUrl('/api/v1/invitations/lookup?token=abc123&x=1')).toBe(
      '/api/v1/invitations/lookup?token=[redacted]&x=1',
    );
    expect(redactUrl('/api/v1/events')).toBe('/api/v1/events');
  });

  it('never writes invitation tokens, cookies or CSRF tokens to the log', async () => {
    const lines: string[] = [];
    const sink = new Writable({
      write(chunk: Buffer, _encoding, done) {
        lines.push(chunk.toString());
        done();
      },
    });
    const app = await buildApp({ config, db, logger: createLogger(config, sink) });
    await app.inject({
      method: 'GET',
      url: '/api/v1/invitations/lookup?token=very-secret-token',
      headers: { cookie: 'hamcomms_session=secret-cookie', 'x-csrf-token': 'secret-csrf' },
    });
    await app.close();
    const log = lines.join('');
    expect(log).toContain('/api/v1/invitations/lookup');
    for (const secret of ['very-secret-token', 'secret-cookie', 'secret-csrf']) {
      expect(log).not.toContain(secret);
    }
  });
});
