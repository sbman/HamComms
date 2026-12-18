import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { inject } from 'vitest';
import { QUEUES, startQueue, stopQueue, type Queue } from '../jobs/queue.ts';
import { enqueueEmail, startEmailWorker } from './email.jobs.ts';
import { describeSendError, type EmailMessage, type Mailer } from './mailer.ts';
import { escapeHtml, layout } from './templates/layout.ts';
import { testEmail } from './templates/test-email.ts';

describe('email templates', () => {
  it('produce HTML and plain-text versions', () => {
    const email = testEmail({
      appUrl: 'http://localhost:5173',
      sentAt: new Date('2027-06-14T07:30:00Z'),
    });

    expect(email.subject).toBe('HamComms test email');
    expect(email.html).toContain('<!doctype html>');
    expect(email.html).toContain('2027-06-14T07:30:00.000Z');
    expect(email.text).toContain('email delivery is working');
    expect(email.text).not.toContain('<');
  });

  it('escape values inserted into HTML', () => {
    expect(escapeHtml(`<script>"x" & 'y'</script>`)).toBe(
      '&lt;script&gt;&quot;x&quot; &amp; &#39;y&#39;&lt;/script&gt;',
    );
    expect(layout({ title: '<b>', bodyHtml: '' })).toContain('<title>&lt;b&gt;</title>');
  });
});

describe('email queue (TR-6.2)', () => {
  let queue: Queue;

  beforeAll(async () => {
    queue = await startQueue(inject('databaseUrl'), { supervise: false });
  });

  afterAll(async () => {
    await stopQueue(queue);
  });

  it('delivers queued email through the mailer', async () => {
    const sent: EmailMessage[] = [];
    const mailer: Mailer = { send: async (message) => void sent.push(message) };
    await startEmailWorker(queue, mailer, { info: () => {}, error: () => {} });

    const message = { to: 'n0call@example.org', subject: 'Hello', html: '<p>Hi</p>', text: 'Hi' };
    const id = await enqueueEmail(queue, message);

    await expect
      .poll(async () => (await queue.findJobs(QUEUES.email, { id }))[0]?.state, {
        timeout: 15_000,
        interval: 250,
      })
      .toBe('completed');
    expect(sent).toEqual([message]);
  });

  it("describes a refused send with the server's reply, never the message or password", () => {
    const refused = Object.assign(new Error('Invalid login: 535 Authentication failed'), {
      code: 'EAUTH',
      command: 'AUTH PLAIN',
      responseCode: 535,
      response: '535 Authentication failed',
    });
    expect(describeSendError(refused)).toEqual({
      message: 'Invalid login: 535 Authentication failed',
      code: 'EAUTH',
      command: 'AUTH PLAIN',
      responseCode: 535,
      response: '535 Authentication failed',
    });
    expect(describeSendError('down')).toEqual({ message: 'down' });
  });
});
