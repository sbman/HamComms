import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, readdir, rename, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { resolveFromRoot, type Config } from '../config.ts';
import { S3Objects, type ObjectInfo } from '../storage/s3.ts';

export type { ObjectInfo };

/** Where backups are kept (TR-11.8): keys such as `db/daily/2026-12-14.dump`. */
export interface BackupStore {
  put(key: string, data: Readable | Buffer): Promise<number>;
  get(key: string): Promise<Readable>;
  delete(key: string): Promise<void>;
  list(prefix: string): Promise<ObjectInfo[]>;
}

const SAFE_KEY = /^[a-z]+(\/[A-Za-z0-9._-]+)+$/;

function checkKey(key: string): string {
  if (!SAFE_KEY.test(key) || key.includes('..')) throw new Error(`Invalid backup key: ${key}`);
  return key;
}

/** Backups in a local folder: for development, tests, or a mounted off-site disk. */
export class LocalBackupStore implements BackupStore {
  private readonly root: string;

  constructor(root: string) {
    this.root = root;
  }

  async put(key: string, data: Readable | Buffer): Promise<number> {
    const file = path.join(this.root, checkKey(key));
    await mkdir(path.dirname(file), { recursive: true });
    const partial = `${file}.partial`;
    try {
      await pipeline(
        Buffer.isBuffer(data) ? Readable.from([data]) : data,
        createWriteStream(partial),
      );
      await rename(partial, file);
    } catch (err) {
      await rm(partial, { force: true });
      throw err;
    }
    return (await stat(file)).size;
  }

  async get(key: string): Promise<Readable> {
    const file = path.join(this.root, checkKey(key));
    await stat(file);
    return createReadStream(file);
  }

  async delete(key: string): Promise<void> {
    await rm(path.join(this.root, checkKey(key)), { force: true });
  }

  async list(prefix: string): Promise<ObjectInfo[]> {
    const found: ObjectInfo[] = [];
    let entries;
    try {
      entries = await readdir(this.root, { recursive: true, withFileTypes: true });
    } catch {
      return [];
    }
    for (const entry of entries) {
      if (!entry.isFile() || entry.name.endsWith('.partial')) continue;
      const full = path.join(entry.parentPath, entry.name);
      const key = path.relative(this.root, full).replaceAll('\\', '/');
      if (!key.startsWith(prefix)) continue;
      const info = await stat(full);
      found.push({ key, sizeBytes: info.size, modifiedAt: info.mtime });
    }
    return found.sort((a, b) => a.key.localeCompare(b.key));
  }
}

/** The configured backup store, or null when backups are off. */
export function createBackupStore(config: Config): BackupStore | null {
  switch (config.BACKUP_DRIVER) {
    case 'none':
      return null;
    case 'local':
      return new LocalBackupStore(resolveFromRoot(config.BACKUP_LOCAL_PATH));
    case 's3':
      return new S3Objects({
        endpoint: config.BACKUP_S3_ENDPOINT!,
        region: config.BACKUP_S3_REGION,
        bucket: config.BACKUP_S3_BUCKET!,
        accessKeyId: config.BACKUP_S3_ACCESS_KEY_ID!,
        secretAccessKey: config.BACKUP_S3_SECRET_ACCESS_KEY!,
      });
  }
}
