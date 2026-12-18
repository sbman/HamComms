import type { FastifyBaseLogger } from 'fastify';
import { QUEUES, type Queue } from '../jobs/queue.ts';
import { describeSendError, type EmailMessage, type Mailer } from './mailer.ts';

/**
 * Queues an email to be sent in the background (TR-6.2). Returns the job id.
 * Failed sends are retried with backoff by the queue.
 */
export async function enqueueEmail(boss: Queue, message: EmailMessage): Promise<string> {
  const id = await boss.send(QUEUES.email, message);
  if (!id) throw new Error('The email job was not queued.');
  return id;
}

/**
 * Starts the worker that delivers queued email. One email per job, so a failed
 * send retries only itself; a few workers polling every half second keep a
 * burst (e.g. a message to a whole event team) from delaying a password reset.
 */
export async function startEmailWorker(
  boss: Queue,
  mailer: Mailer,
  log: Pick<FastifyBaseLogger, 'info' | 'error'>,
  /** Called after each successful send, e.g. to count emails per month (TR-13.9). */
  onSent?: () => Promise<unknown>,
): Promise<void> {
  const options = { batchSize: 1, localConcurrency: 3, pollingIntervalSeconds: 0.5 };
  await boss.work<EmailMessage>(QUEUES.email, options, async (jobs) => {
    for (const job of jobs) {
      try {
        await mailer.send(job.data);
      } catch (error) {
        // The queue retries; the log says why it failed (no recipient or password).
        log.error(
          { jobId: job.id, subject: job.data.subject, smtp: describeSendError(error) },
          'Email could not be sent',
        );
        throw error;
      }
      log.info({ jobId: job.id, subject: job.data.subject }, 'Email sent');
      // Counting must never cause a resend.
      await onSent?.().catch((error: unknown) =>
        log.error({ jobId: job.id, error: String(error) }, 'Email counter not updated'),
      );
    }
  });
}
