import { createReadStream, createWriteStream } from 'node:fs';
import { access, mkdir, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { v7 as uuidv7 } from 'uuid';
import type { FileStorage, StoredFile } from './storage.ts';

// Keys look like 2026/12/<uuid>.pdf. Anything else is rejected, which rules
// out path traversal such as ../../etc/passwd.
const KEY_PATTERN = /^\d{4}\/\d{2}\/[0-9a-f-]{36}(\.[a-z0-9]{1,10})?$/;

export class LocalDiskStorage implements FileStorage {
  constructor(private readonly root: string) {}

  async put(data: Readable | Buffer, options: { extension?: string } = {}): Promise<StoredFile> {
    const now = new Date();
    const ext = sanitizeExtension(options.extension);
    const key = `${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, '0')}/${uuidv7()}${ext}`;
    const file = this.pathFor(key);

    await mkdir(path.dirname(file), { recursive: true });
    const source = Buffer.isBuffer(data) ? Readable.from([data]) : data;
    try {
      await pipeline(source, createWriteStream(file, { flags: 'wx' }));
    } catch (err) {
      await rm(file, { force: true });
      throw err;
    }
    const { size } = await stat(file);
    return { key, sizeBytes: size };
  }

  async get(key: string): Promise<Readable> {
    const file = this.pathFor(key);
    await access(file);
    return createReadStream(file);
  }

  async delete(key: string): Promise<void> {
    await rm(this.pathFor(key), { force: true });
  }

  async exists(key: string): Promise<boolean> {
    try {
      await access(this.pathFor(key));
      return true;
    } catch {
      return false;
    }
  }

  private pathFor(key: string): string {
    if (!KEY_PATTERN.test(key)) throw new Error(`Invalid storage key: ${key}`);
    return path.join(this.root, key);
  }
}

function sanitizeExtension(extension: string | undefined): string {
  const cleaned = (extension ?? '').toLowerCase().replace(/^\./, '');
  return /^[a-z0-9]{1,10}$/.test(cleaned) ? `.${cleaned}` : '';
}
