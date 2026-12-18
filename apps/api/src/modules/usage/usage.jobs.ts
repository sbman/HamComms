import type { FastifyBaseLogger } from 'fastify';
import type { Config } from '../../config.ts';
import type { EmailMessage } from '../../email/mailer.ts';
import { QUEUES, type Queue } from '../../jobs/queue.ts';
import { sendUsageWarnings, type UsageDeps } from './usage.service.ts';

/** FR-16.6: a daily look at the figures, warning Administrators once a month per figure. */
export async function startUsageJobs(
  queue: Queue,
  deps: UsageDeps & { config: Config; sendEmail: (m: EmailMessage) => Promise<unknown> },
  log: Pick<FastifyBaseLogger, 'info'>,
) {
  await queue.schedule(QUEUES.usageCheck, '20 6 * * *', null, { tz: 'UTC' });
  await queue.work(QUEUES.usageCheck, async () => {
    const sent = await sendUsageWarnings(deps);
    if (sent) log.info({ sent }, 'Usage warnings sent');
  });
}
