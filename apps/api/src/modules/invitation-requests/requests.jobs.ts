import type { FastifyBaseLogger } from 'fastify';
import type { Config } from '../../config.ts';
import type { Database } from '../../db/client.ts';
import { QUEUES, type Queue } from '../../jobs/queue.ts';
import { importFccLicences } from '../../licences/fcc-import.ts';
import {
  createCallookSource,
  createFccSource,
  type LicenceSource,
} from '../../licences/licences.ts';
import { checkCallsignChange } from '../profile/callsign-changes.ts';
import { maintainRequests, processRequest, type RequestDeps } from './requests.service.ts';

/** The licence check's sources (TR-13.1, TR-13.3): callook.info first, the FCC copy as backup. */
export function createLicenceSources(config: Config, db: Database): LicenceSource[] {
  return [
    ...(config.LICENCE_LOOKUP_URL === 'off'
      ? []
      : [createCallookSource(config.LICENCE_LOOKUP_URL, config.APP_URL)]),
    createFccSource(db),
  ];
}

/**
 * The background work of invitation requests: deciding confirmed requests
 * (FR-18.4–FR-18.6), hourly housekeeping (FR-18.2, FR-18.7, FR-18.9), and
 * the weekly FCC import (TR-13.3), when it is turned on.
 */
export async function startRequestJobs(
  queue: Queue,
  deps: RequestDeps,
  log: Pick<FastifyBaseLogger, 'info' | 'error'>,
): Promise<void> {
  await queue.work<{ id: string }>(QUEUES.invitationRequest, async (jobs) => {
    for (const job of jobs) await processRequest(deps, job.data.id);
  });
  // FR-7.16: licence checks of changed callsigns.
  await queue.work<{ id: string }>(QUEUES.callsignCheck, async (jobs) => {
    for (const job of jobs) await checkCallsignChange(deps, job.data.id);
  });
  await queue.schedule(QUEUES.requestMaintenance, '17 * * * *', null, { tz: 'UTC' });
  await queue.work(QUEUES.requestMaintenance, async () => maintainRequests(deps));
  if (deps.config.FCC_IMPORT ?? deps.config.NODE_ENV === 'production') {
    // Sundays at 06:40 UTC, after the FCC's weekly file is published.
    await queue.schedule(QUEUES.fccImport, '40 6 * * 0', null, { tz: 'UTC' });
    await queue.work(QUEUES.fccImport, async () => {
      const loaded = await importFccLicences(
        deps.db,
        deps.config.FCC_IMPORT_URL,
        deps.config.APP_URL,
      );
      log.info({ loaded }, 'FCC licence copy imported');
    });
  } else {
    await queue.unschedule(QUEUES.fccImport);
  }
}
