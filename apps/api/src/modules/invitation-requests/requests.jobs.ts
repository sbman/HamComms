import type { Config } from '../../config.ts';
import { QUEUES, type Queue } from '../../jobs/queue.ts';
import { createCallookSource, type LicenceSource } from '../../licences/licences.ts';
import { checkCallsignChange } from '../profile/callsign-changes.ts';
import { maintainRequests, processRequest, type RequestDeps } from './requests.service.ts';

/** The licence check's sources (TR-13.1): callook.info, unless turned off. */
export function createLicenceSources(config: Config): LicenceSource[] {
  return config.LICENCE_LOOKUP_URL === 'off'
    ? []
    : [createCallookSource(config.LICENCE_LOOKUP_URL, config.APP_URL)];
}

/**
 * The background work of invitation requests: deciding confirmed requests
 * (FR-18.4–FR-18.6) and hourly housekeeping (FR-18.2, FR-18.7, FR-18.9).
 */
export async function startRequestJobs(queue: Queue, deps: RequestDeps): Promise<void> {
  await queue.work<{ id: string }>(QUEUES.invitationRequest, async (jobs) => {
    for (const job of jobs) await processRequest(deps, job.data.id);
  });
  // FR-7.16: licence checks of changed callsigns.
  await queue.work<{ id: string }>(QUEUES.callsignCheck, async (jobs) => {
    for (const job of jobs) await checkCallsignChange(deps, job.data.id);
  });
  await queue.schedule(QUEUES.requestMaintenance, '17 * * * *', null, { tz: 'UTC' });
  await queue.work(QUEUES.requestMaintenance, async () => maintainRequests(deps));
}
