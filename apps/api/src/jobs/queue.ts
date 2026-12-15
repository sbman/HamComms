import { PgBoss } from 'pg-boss';

export const QUEUE_SCHEMA = 'pgboss';

/** Every background job queue. Add new queues here. */
export const QUEUES = {
  email: 'email.send',
  backup: 'backup.daily',
} as const;

type QueueName = (typeof QUEUES)[keyof typeof QUEUES];

const QUEUE_OPTIONS: Record<QueueName, Parameters<PgBoss['createQueue']>[1]> = {
  [QUEUES.email]: { retryLimit: 5, retryDelay: 30, retryBackoff: true, expireInSeconds: 300 },
  // A failed backup is tried twice more, 15 minutes apart; one run can take a while.
  [QUEUES.backup]: { retryLimit: 2, retryDelay: 900, expireInSeconds: 3600 },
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
