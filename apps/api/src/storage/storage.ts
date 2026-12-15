import type { Readable } from 'node:stream';
import type { Config } from '../config.ts';
import { resolveFromRoot } from '../config.ts';
import { LocalDiskStorage } from './local-disk.ts';
import { S3Objects, S3Storage } from './s3.ts';

export interface StoredFile {
  /** Generated storage key; never derived from the uploaded file name (TR-7.2). */
  key: string;
  sizeBytes: number;
}

/**
 * Where uploaded files live (TR-7.1). File metadata (owner, original name,
 * type) belongs in the database; storage only holds the bytes.
 */
export interface FileStorage {
  put(data: Readable | Buffer, options?: { extension?: string }): Promise<StoredFile>;
  /** Writes a file under a key it had before, e.g. when restoring a backup. */
  putAt(key: string, data: Readable | Buffer): Promise<void>;
  get(key: string): Promise<Readable>;
  delete(key: string): Promise<void>;
  exists(key: string): Promise<boolean>;
}

export function createStorage(config: Config): FileStorage {
  switch (config.STORAGE_DRIVER) {
    case 'local':
      return new LocalDiskStorage(resolveFromRoot(config.STORAGE_LOCAL_PATH));
    case 's3':
      return new S3Storage(
        new S3Objects({
          endpoint: config.S3_ENDPOINT!,
          region: config.S3_REGION,
          bucket: config.S3_BUCKET!,
          accessKeyId: config.S3_ACCESS_KEY_ID!,
          secretAccessKey: config.S3_SECRET_ACCESS_KEY!,
        }),
      );
  }
}
