import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  NoSuchKey,
  NotFound,
  S3Client,
} from '@aws-sdk/client-s3';
import { Upload } from '@aws-sdk/lib-storage';
import { Readable } from 'node:stream';
import { checkStorageKey, newStorageKey } from './keys.ts';
import type { FileStorage, StoredFile } from './storage.ts';

export interface S3Settings {
  endpoint: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
}

export interface ObjectRange {
  body: Readable;
  /** True when only part was sent (HTTP 206). */
  partial: boolean;
  contentRange: string | null;
  contentLength: number | null;
  contentType: string | null;
  etag: string | null;
}

/** A Range the storage couldn't satisfy (HTTP 416). */
export const isBadRange = (err: unknown) =>
  (err as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode === 416 ||
  (err as { name?: string }).name === 'InvalidRange';

export interface ObjectInfo {
  key: string;
  sizeBytes: number;
  modifiedAt: Date;
}

const isMissing = (err: unknown) =>
  err instanceof NoSuchKey ||
  err instanceof NotFound ||
  (err as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode === 404;

/**
 * Objects in one bucket of S3-compatible storage (Cloudflare R2, Backblaze B2,
 * AWS S3, MinIO…), addressed by key.
 */
export class S3Objects {
  private readonly client: S3Client;
  private readonly bucket: string;

  constructor(settings: S3Settings) {
    this.bucket = settings.bucket;
    this.client = new S3Client({
      endpoint: settings.endpoint,
      region: settings.region,
      credentials: {
        accessKeyId: settings.accessKeyId,
        secretAccessKey: settings.secretAccessKey,
      },
      // Bucket in the path, not the host name: works with every provider.
      forcePathStyle: true,
      // R2 and other non-AWS providers reject the newer default checksums.
      requestChecksumCalculation: 'WHEN_REQUIRED',
      responseChecksumValidation: 'WHEN_REQUIRED',
    });
  }

  /** Streams `data` to `key`, in parts if it is large; returns its size. */
  async put(key: string, data: Readable | Buffer): Promise<number> {
    let size = 0;
    const body = Buffer.isBuffer(data)
      ? data
      : data.map((chunk: Buffer) => {
          size += chunk.length;
          return chunk;
        });
    await new Upload({
      client: this.client,
      params: { Bucket: this.bucket, Key: key, Body: body },
    }).done();
    return Buffer.isBuffer(data) ? data.length : size;
  }

  async get(key: string): Promise<Readable> {
    const res = await this.client.send(new GetObjectCommand({ Bucket: this.bucket, Key: key }));
    if (!(res.Body instanceof Readable)) throw new Error(`No content for ${key}`);
    return res.Body;
  }

  /**
   * Part or all of an object, as an HTTP `Range` asks (e.g. `bytes=0-16383`),
   * for passing straight through to a browser (TR-13.13). Null if it's missing.
   */
  async getRange(key: string, range?: string): Promise<ObjectRange | null> {
    try {
      const res = await this.client.send(
        new GetObjectCommand({ Bucket: this.bucket, Key: key, Range: range }),
      );
      if (!(res.Body instanceof Readable)) throw new Error(`No content for ${key}`);
      return {
        body: res.Body,
        partial: Boolean(res.ContentRange),
        contentRange: res.ContentRange ?? null,
        contentLength: res.ContentLength ?? null,
        contentType: res.ContentType ?? null,
        etag: res.ETag ?? null,
      };
    } catch (err) {
      if (isMissing(err)) return null;
      throw err;
    }
  }

  async delete(key: string): Promise<void> {
    await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
  }

  /** An object's size in bytes, or null when it's missing. */
  async size(key: string): Promise<number | null> {
    try {
      const head = await this.client.send(new HeadObjectCommand({ Bucket: this.bucket, Key: key }));
      return head.ContentLength ?? null;
    } catch (err) {
      if (isMissing(err)) return null;
      throw err;
    }
  }

  async exists(key: string): Promise<boolean> {
    try {
      await this.client.send(new HeadObjectCommand({ Bucket: this.bucket, Key: key }));
      return true;
    } catch (err) {
      if (isMissing(err)) return false;
      throw err;
    }
  }

  async list(prefix: string): Promise<ObjectInfo[]> {
    const found: ObjectInfo[] = [];
    let token: string | undefined;
    do {
      const page = await this.client.send(
        new ListObjectsV2Command({
          Bucket: this.bucket,
          Prefix: prefix,
          ContinuationToken: token,
        }),
      );
      for (const o of page.Contents ?? []) {
        if (o.Key) {
          found.push({
            key: o.Key,
            sizeBytes: o.Size ?? 0,
            modifiedAt: o.LastModified ?? new Date(0),
          });
        }
      }
      token = page.IsTruncated ? page.NextContinuationToken : undefined;
    } while (token);
    return found;
  }
}

/** Uploaded files in S3-compatible storage (TR-7.1); the bucket must be private (TR-7.4). */
export class S3Storage implements FileStorage {
  private readonly objects: S3Objects;

  constructor(objects: S3Objects) {
    this.objects = objects;
  }

  async put(data: Readable | Buffer, options: { extension?: string } = {}): Promise<StoredFile> {
    const key = newStorageKey(options.extension);
    const sizeBytes = await this.objects.put(key, data);
    return { key, sizeBytes };
  }

  async putAt(key: string, data: Readable | Buffer): Promise<void> {
    await this.objects.put(checkStorageKey(key), data);
  }

  async get(key: string): Promise<Readable> {
    return this.objects.get(checkStorageKey(key));
  }

  async delete(key: string): Promise<void> {
    return this.objects.delete(checkStorageKey(key));
  }

  async exists(key: string): Promise<boolean> {
    return this.objects.exists(checkStorageKey(key));
  }
}
