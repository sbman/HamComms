import { createReadStream, createWriteStream } from 'node:fs';
import { access, mkdir, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { checkStorageKey, newStorageKey } from './keys.ts';
import type { FileStorage, StoredFile } from './storage.ts';

export class LocalDiskStorage implements FileStorage {
  private readonly root: string;

  constructor(root: string) {
    this.root = root;
  }

  async put(data: Readable | Buffer, options: { extension?: string } = {}): Promise<StoredFile> {
    const key = newStorageKey(options.extension);
    await this.putAt(key, data);
    const { size } = await stat(this.pathFor(key));
    return { key, sizeBytes: size };
  }

  async putAt(key: string, data: Readable | Buffer): Promise<void> {
    const file = this.pathFor(key);
    await mkdir(path.dirname(file), { recursive: true });
    const source = Buffer.isBuffer(data) ? Readable.from([data]) : data;
    try {
      await pipeline(source, createWriteStream(file, { flags: 'wx' }));
    } catch (err) {
      await rm(file, { force: true });
      throw err;
    }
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
    return path.join(this.root, checkStorageKey(key));
  }
}
