// `pnpm email:test [address]`: queue a test email and wait until it is delivered.
// In development it arrives in Mailpit: http://localhost:8025
import { loadConfig, loadDotEnv } from '../config.ts';
import { enqueueEmail, startEmailWorker } from '../email/email.jobs.ts';
import { createSmtpMailer } from '../email/mailer.ts';
import { testEmail } from '../email/templates/test-email.ts';
import { QUEUES, startQueue, stopQueue } from '../jobs/queue.ts';

loadDotEnv();
const config = loadConfig();
const to = process.argv[2] ?? 'test@hamcomms.local';

const queue = await startQueue(config.DATABASE_URL, { supervise: false });
const id = await enqueueEmail(queue, {
  to,
  ...testEmail({ appUrl: config.APP_URL, sentAt: new Date() }),
});
console.log(`Queued test email to ${to} (job ${id}).`);

// Deliver it from here too, in case the API server isn't running.
await startEmailWorker(queue, createSmtpMailer(config), { info: () => {} });

let state = 'created';
for (let i = 0; i < 60 && !['completed', 'failed'].includes(state); i++) {
  await new Promise((resolve) => setTimeout(resolve, 500));
  const [job] = await queue.findJobs(QUEUES.email, { id });
  state = job?.state ?? state;
}
await stopQueue(queue);

if (state !== 'completed') {
  console.error(`Test email was not delivered (job state: ${state}).`);
  process.exit(1);
}
console.log('Test email delivered.');
