import type { R2Prices } from '@hamcomms/shared';
import { z } from 'zod';

/** The month's R2 figures as Cloudflare counts them (FR-16.7). */
export interface R2Month {
  /** The largest stored size this month, all buckets together, in bytes. */
  storageBytes: number;
  objectCount: number;
  classAOps: number;
  classBOps: number;
}

/** Reads R2 analytics; tests use a fake, and nothing calls Cloudflare unless configured. */
export interface R2Analytics {
  month(now: Date): Promise<R2Month>;
}

export class R2Unavailable extends Error {}

// Cloudflare's billing classes for R2 operations; anything else (deletes,
// aborted uploads) is free and not counted.
const CLASS_A = new Set([
  'ListBuckets',
  'PutBucket',
  'ListObjects',
  'PutObject',
  'CopyObject',
  'CompleteMultipartUpload',
  'CreateMultipartUpload',
  'ListMultipartUploads',
  'UploadPart',
  'UploadPartCopy',
  'ListParts',
  'PutBucketEncryption',
  'PutBucketCors',
  'PutBucketLifecycleConfiguration',
  'LifecycleStorageTierTransition',
]);
const CLASS_B = new Set([
  'HeadBucket',
  'HeadObject',
  'GetObject',
  'UsageSummary',
  'GetBucketEncryption',
  'GetBucketLocation',
  'GetBucketCors',
  'GetBucketLifecycleConfiguration',
]);

const QUERY = `query R2Usage($account: String!, $start: Time!, $end: Time!) {
  viewer {
    accounts(filter: { accountTag: $account }) {
      storage: r2StorageAdaptiveGroups(
        limit: 1000
        filter: { datetime_geq: $start, datetime_leq: $end }
      ) {
        max { objectCount payloadSize metadataSize }
        dimensions { bucketName }
      }
      operations: r2OperationsAdaptiveGroups(
        limit: 1000
        filter: { datetime_geq: $start, datetime_leq: $end }
      ) {
        sum { requests }
        dimensions { actionType }
      }
    }
  }
}`;

const count = z.coerce.number().finite().nonnegative();
const reply = z.object({
  data: z.object({
    viewer: z.object({
      accounts: z
        .array(
          z.object({
            storage: z.array(
              z.object({
                max: z.object({ objectCount: count, payloadSize: count, metadataSize: count }),
                dimensions: z.object({ bucketName: z.string() }),
              }),
            ),
            operations: z.array(
              z.object({
                sum: z.object({ requests: count }),
                dimensions: z.object({ actionType: z.string() }),
              }),
            ),
          }),
        )
        .length(1),
    }),
  }),
});

/** The first moment of the month (UTC). */
export const monthStart = (now: Date) =>
  new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));

/**
 * Cloudflare's GraphQL Analytics API (TR-13.10), with a token limited to
 * reading account analytics. A 10-second timeout; a failed request or an
 * unexpected answer throws `R2Unavailable` (NFR-3.7).
 */
export function createR2Analytics(
  accountId: string,
  token: string,
  endpoint = 'https://api.cloudflare.com/client/v4/graphql',
): R2Analytics {
  return {
    async month(now) {
      let body: unknown;
      try {
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            query: QUERY,
            variables: {
              account: accountId,
              start: monthStart(now).toISOString(),
              end: now.toISOString(),
            },
          }),
          signal: AbortSignal.timeout(10_000),
        });
        if (!res.ok) throw new R2Unavailable(`Cloudflare answered ${res.status}.`);
        body = await res.json();
      } catch (err) {
        if (err instanceof R2Unavailable) throw err;
        throw new R2Unavailable(`Cloudflare couldn't be reached: ${String(err)}`);
      }
      const errors = (body as { errors?: { message?: string }[] } | null)?.errors;
      if (errors?.length)
        throw new R2Unavailable(`Cloudflare refused the query: ${errors[0]?.message ?? 'error'}`);
      const parsed = reply.safeParse(body);
      if (!parsed.success) throw new R2Unavailable('Cloudflare sent an unexpected answer.');
      const account = parsed.data.data.viewer.accounts[0]!;
      // The largest size each bucket reached this month, added up.
      const buckets = new Map<string, { bytes: number; objects: number }>();
      for (const row of account.storage) {
        const bytes = row.max.payloadSize + row.max.metadataSize;
        const was = buckets.get(row.dimensions.bucketName);
        if (!was || bytes > was.bytes)
          buckets.set(row.dimensions.bucketName, { bytes, objects: row.max.objectCount });
      }
      let classAOps = 0;
      let classBOps = 0;
      for (const row of account.operations) {
        if (CLASS_A.has(row.dimensions.actionType)) classAOps += row.sum.requests;
        else if (CLASS_B.has(row.dimensions.actionType)) classBOps += row.sum.requests;
      }
      return {
        storageBytes: [...buckets.values()].reduce((n, b) => n + b.bytes, 0),
        objectCount: [...buckets.values()].reduce((n, b) => n + b.objects, 0),
        classAOps,
        classBOps,
      };
    },
  };
}

/** The configured R2 analytics, or none (TR-13.10). */
export function r2AnalyticsFrom(config: {
  CLOUDFLARE_ACCOUNT_ID?: string | undefined;
  CLOUDFLARE_ANALYTICS_TOKEN?: string | undefined;
}): R2Analytics | null {
  return config.CLOUDFLARE_ACCOUNT_ID && config.CLOUDFLARE_ANALYTICS_TOKEN
    ? createR2Analytics(config.CLOUDFLARE_ACCOUNT_ID, config.CLOUDFLARE_ANALYTICS_TOKEN)
    : null;
}

/** FR-16.8, TR-13.17: the R2 cost estimate's prices, from the configuration. */
export function r2PricesFrom(config: {
  R2_STORAGE_PRICE_PER_GB: number;
  R2_FREE_STORAGE_GB: number;
  R2_CLASS_A_PRICE_PER_MILLION: number;
  R2_FREE_CLASS_A_MILLIONS: number;
  R2_CLASS_B_PRICE_PER_MILLION: number;
  R2_FREE_CLASS_B_MILLIONS: number;
}): R2Prices {
  return {
    storagePerGb: config.R2_STORAGE_PRICE_PER_GB,
    freeStorageGb: config.R2_FREE_STORAGE_GB,
    classAPerMillion: config.R2_CLASS_A_PRICE_PER_MILLION,
    freeClassAMillions: config.R2_FREE_CLASS_A_MILLIONS,
    classBPerMillion: config.R2_CLASS_B_PRICE_PER_MILLION,
    freeClassBMillions: config.R2_FREE_CLASS_B_MILLIONS,
  };
}
