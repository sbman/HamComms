import { CreateBucketCommand, S3Client } from '@aws-sdk/client-s3';
import { Readable } from 'node:stream';
import { buffer, text } from 'node:stream/consumers';
import { GenericContainer, Wait, type StartedTestContainer } from 'testcontainers';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { S3Objects, S3Storage, type S3Settings } from './s3.ts';

// A real S3-compatible server (Adobe S3Mock, Apache-2.0), standing in for
// Cloudflare R2. Pinned by digest so the test doesn't change under us.
const S3MOCK =
  'adobe/s3mock@sha256:ab01a6946750f451ca215a47e91030695b260e4003b8a5a6201d25029b8fca92';

describe('S3-compatible storage (TR-7.1)', () => {
  let container: StartedTestContainer;
  let settings: S3Settings;

  beforeAll(async () => {
    container = await new GenericContainer(S3MOCK)
      .withExposedPorts(9090)
      .withWaitStrategy(Wait.forHttp('/', 9090).forStatusCodeMatching((s) => s < 500))
      .start();
    settings = {
      endpoint: `http://${container.getHost()}:${container.getMappedPort(9090)}`,
      region: 'auto',
      bucket: 'hamcomms-uploads',
      accessKeyId: 'test',
      secretAccessKey: 'test',
    };
    const client = new S3Client({
      endpoint: settings.endpoint,
      region: 'us-east-1',
      forcePathStyle: true,
      credentials: { accessKeyId: 'test', secretAccessKey: 'test' },
    });
    await client.send(new CreateBucketCommand({ Bucket: settings.bucket }));
    client.destroy();
  }, 180_000);
  afterAll(async () => container?.stop());

  it('TR-7.1 stores, reads and deletes uploaded files under generated keys', async () => {
    const storage = new S3Storage(new S3Objects(settings));
    const stored = await storage.put(Buffer.from('course map'), { extension: 'PDF' });
    expect(stored.key).toMatch(/^\d{4}\/\d{2}\/[0-9a-f-]{36}\.pdf$/);
    expect(stored.sizeBytes).toBe(10);
    expect(await text(await storage.get(stored.key))).toBe('course map');
    expect(await storage.exists(stored.key)).toBe(true);

    await storage.delete(stored.key);
    expect(await storage.exists(stored.key)).toBe(false);
    await expect(storage.get('../../etc/passwd')).rejects.toThrow(/Invalid storage key/);
  });

  it('TR-7.1 streams large files in parts', async () => {
    const storage = new S3Storage(new S3Objects(settings));
    const big = Buffer.alloc(12 * 1024 * 1024, 7);
    const stored = await storage.put(Readable.from([big.subarray(0, 6e6), big.subarray(6e6)]));
    expect(stored.sizeBytes).toBe(big.length);
    expect((await buffer(await storage.get(stored.key))).equals(big)).toBe(true);
  });

  it('TR-11.8 keeps backups by key and lists them by prefix', async () => {
    const objects = new S3Objects(settings);
    await objects.put('db/daily/2026-12-13.dump', Buffer.from('a'));
    await objects.put('db/daily/2026-12-14.dump', Readable.from([Buffer.from('bb')]));
    await objects.put('files/2026/12/x.txt', Buffer.from('c'));
    const daily = await objects.list('db/daily/');
    expect(daily.map((o) => [o.key, o.sizeBytes])).toEqual([
      ['db/daily/2026-12-13.dump', 1],
      ['db/daily/2026-12-14.dump', 2],
    ]);
    expect(daily[0]?.modifiedAt).toBeInstanceOf(Date);
  });
});
