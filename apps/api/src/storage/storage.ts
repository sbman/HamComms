import type { Readable } from 'node:stream';
import type { Config } from '../config.ts';
import { resolveFromRoot } from '../config.ts';
import { LocalDiskStorage } from './local-disk.ts';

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
  get(key: string): Promise<Readable>;
  delete(key: string): Promise<void>;
  exists(key: string): Promise<boolean>;
}

export function createStorage(config: Config): FileStorage {
  switch (config.STORAGE_DRIVER) {
    case 'local':
      return new LocalDiskStorage(resolveFromRoot(config.STORAGE_LOCAL_PATH));
  }
}
