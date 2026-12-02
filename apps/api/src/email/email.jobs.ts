import type { FastifyBaseLogger } from 'fastify';
import { QUEUES, type Queue } from '../jobs/queue.ts';
import type { EmailMessage, Mailer } from './mailer.ts';

/**
 * Queues an email to be sent in the background (TR-6.2). Returns the job id.
 * Failed sends are retried with backoff by the queue.
 */
export async function enqueueEmail(boss: Queue, message: EmailMessage): Promise<string> {
  const id = await boss.send(QUEUES.email, message);
  if (!id) throw new Error('The email job was not queued.');
  return id;
}

/** Starts the worker that delivers queued email. */
export async function startEmailWorker(
  boss: Queue,
  mailer: Mailer,
  log: Pick<FastifyBaseLogger, 'info'>,
): Promise<void> {
  await boss.work<EmailMessage>(QUEUES.email, async (jobs) => {
    for (const job of jobs) {
      await mailer.send(job.data);
      log.info({ jobId: job.id, subject: job.data.subject }, 'Email sent');
    }
  });
}
