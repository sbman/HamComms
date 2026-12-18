import { PgBoss } from 'pg-boss';

export const QUEUE_SCHEMA = 'pgboss';

/** Every background job queue. Add new queues here. */
export const QUEUES = {
  email: 'email.send',
  backup: 'backup.daily',
  /** FR-18.4–FR-18.6: deciding a confirmed invitation request. */
  invitationRequest: 'invitation-request.check',
  callsignCheck: 'callsign.check',
  /** FR-18.2, FR-18.7, FR-18.9: expiring and removing requests, hourly. */
  requestMaintenance: 'invitation-request.maintenance',
  /** TR-13.3: the weekly FCC licence import. */
  fccImport: 'fcc.import',
  /** FR-15.13, FR-15.15: notices of what is newly due under the retention policy, daily. */
  retentionNotices: 'retention.notices',
  /** FR-15.10: the Administrators' monthly summary. */
  retentionSummary: 'retention.summary',
  /** TR-4.15: stored files of removed events. */
  filesDelete: 'files.delete',
  /** FR-15.2: ended sessions and used or expired links, daily. */
  expireRecords: 'records.expire',
  /** TR-4.16: audit entries past the retention period, monthly, with the owner's credentials. */
  purgeAudit: 'audit.purge',
} as const;

type QueueName = (typeof QUEUES)[keyof typeof QUEUES];

const QUEUE_OPTIONS: Record<QueueName, Parameters<PgBoss['createQueue']>[1]> = {
  [QUEUES.email]: { retryLimit: 5, retryDelay: 30, retryBackoff: true, expireInSeconds: 300 },
  // A failed backup is tried twice more, 15 minutes apart; one run can take a while.
  [QUEUES.backup]: { retryLimit: 2, retryDelay: 900, expireInSeconds: 3600 },
  [QUEUES.invitationRequest]: { retryLimit: 3, retryDelay: 60, expireInSeconds: 120 },
  [QUEUES.callsignCheck]: { retryLimit: 3, retryDelay: 60, expireInSeconds: 120 },
  [QUEUES.requestMaintenance]: { retryLimit: 1, expireInSeconds: 600 },
  // The download is large; a failed import is tried again an hour later.
  [QUEUES.fccImport]: { retryLimit: 2, retryDelay: 3600, expireInSeconds: 3600 },
  [QUEUES.retentionNotices]: { retryLimit: 2, retryDelay: 600, expireInSeconds: 1800 },
  [QUEUES.retentionSummary]: { retryLimit: 2, retryDelay: 600, expireInSeconds: 600 },
  // Retried until done, so no file outlives its records (TR-4.15).
  [QUEUES.filesDelete]: {
    retryLimit: 20,
    retryDelay: 300,
    retryBackoff: true,
    expireInSeconds: 600,
  },
  [QUEUES.expireRecords]: { retryLimit: 1, expireInSeconds: 600 },
  [QUEUES.purgeAudit]: { retryLimit: 2, retryDelay: 3600, expireInSeconds: 1800 },
};

export type Queue = PgBoss;

interface StartOptions {
  /** Install or upgrade the pg-boss tables. Only the migration role may do this. */
  install?: boolean;
  /** Run maintenance and scheduling. Off for short-lived scripts. */
  supervise?: boolean;
  onError?: (err: Error) => void;
}

/**
 * Starts pg-boss, the PostgreSQL-backed job queue (TR-3.7), and makes sure
 * every queue exists.
 */
export async function startQueue(
  connectionString: string,
  { install = false, supervise = true, onError }: StartOptions = {},
): Promise<Queue> {
  const boss = new PgBoss({
    connectionString,
    schema: QUEUE_SCHEMA,
    migrate: install,
    createSchema: install,
    supervise,
    schedule: supervise,
  });
  boss.on('error', (err: Error) => onError?.(err));

  try {
    await boss.start();
  } catch (err) {
    throw new Error(
      `Could not start the job queue. If its tables are missing, run \`pnpm db:migrate\`. (${String(err)})`,
      { cause: err },
    );
  }

  for (const name of Object.values(QUEUES)) {
    await boss.createQueue(name, QUEUE_OPTIONS[name]);
  }
  return boss;
}

export async function stopQueue(boss: Queue): Promise<void> {
  await boss.stop({ graceful: true, timeout: 10_000 });
}
