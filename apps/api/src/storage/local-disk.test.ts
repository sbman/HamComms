import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { text } from 'node:stream/consumers';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { LocalDiskStorage } from './local-disk.ts';

describe('LocalDiskStorage', () => {
  let root: string;
  let storage: LocalDiskStorage;

  beforeEach(async () => {
    root = await mkdtemp(path.join(tmpdir(), 'hamcomms-storage-'));
    storage = new LocalDiskStorage(root);
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it('stores, reads and deletes a file', async () => {
    const stored = await storage.put(Buffer.from('course map'), { extension: 'PDF' });

    expect(stored.key).toMatch(/^\d{4}\/\d{2}\/[0-9a-f-]{36}\.pdf$/);
    expect(stored.sizeBytes).toBe(10);
    expect(await text(await storage.get(stored.key))).toBe('course map');

    await storage.delete(stored.key);
    expect(await storage.exists(stored.key)).toBe(false);
  });

  it('accepts streams', async () => {
    const stored = await storage.put(Readable.from(['part one, ', 'part two']));

    expect(await text(await storage.get(stored.key))).toBe('part one, part two');
  });

  it('TR-7.2 generates its own file names and drops unsafe extensions', async () => {
    const stored = await storage.put(Buffer.from('x'), { extension: '../../evil.sh' });

    expect(stored.key).not.toContain('evil');
    expect(stored.key).toMatch(/[0-9a-f-]{36}$/);
  });

  it('rejects keys that could escape the storage folder', async () => {
    await expect(storage.get('../../etc/passwd')).rejects.toThrow(/Invalid storage key/);
    await expect(storage.delete('2026/12/../../x')).rejects.toThrow(/Invalid storage key/);
  });
});
