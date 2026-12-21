// Uploads one large file to the map data bucket as planet.pmtiles, in parts,
// so an interrupted upload carries on where it stopped (Deployment.md §3.2a).
// Run by tools/upload-map-data.sh; usage: node tools/upload-pmtiles.mjs FILE
//
// The multipart upload's id is kept beside the file in FILE.upload.json (no
// keys in it). Running again asks the bucket which parts it already has and
// sends only the rest. R2 drops an unfinished upload after about 7 days.
//
// Environment: MAP_TILES_S3_ENDPOINT, MAP_TILES_S3_BUCKET, UPLOAD_ACCESS_KEY_ID,
// UPLOAD_SECRET_ACCESS_KEY; optional MAP_TILES_S3_KEY (planet.pmtiles),
// MAP_TILES_S3_REGION (auto), MAP_UPLOAD_PART_MB (256), MAP_UPLOAD_CONCURRENCY (4).
import { createHash } from 'node:crypto';
import { open, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';

// The AWS SDK is a dependency of the API package.
const require = createRequire(new URL('../apps/api/package.json', import.meta.url));
const {
  AbortMultipartUploadCommand,
  CompleteMultipartUploadCommand,
  CreateMultipartUploadCommand,
  HeadObjectCommand,
  ListPartsCommand,
  S3Client,
  UploadPartCommand,
} = require('@aws-sdk/client-s3');

const MiB = 1024 * 1024;
const file = process.argv[2];
if (!file) fail('Usage: node tools/upload-pmtiles.mjs FILE');

const env = (name, fallback) => {
  const value = process.env[name] || fallback;
  if (!value) fail(`${name} is needed.`);
  return value;
};
const endpoint = env('MAP_TILES_S3_ENDPOINT');
const bucket = env('MAP_TILES_S3_BUCKET');
const key = env('MAP_TILES_S3_KEY', 'planet.pmtiles');
const concurrency = Math.max(1, Number(env('MAP_UPLOAD_CONCURRENCY', '4')));
const client = new S3Client({
  endpoint,
  region: env('MAP_TILES_S3_REGION', 'auto'),
  forcePathStyle: true,
  requestChecksumCalculation: 'WHEN_REQUIRED',
  responseChecksumValidation: 'WHEN_REQUIRED',
  credentials: {
    accessKeyId: env('UPLOAD_ACCESS_KEY_ID'),
    secretAccessKey: env('UPLOAD_SECRET_ACCESS_KEY'),
  },
});

const info = await stat(file).catch(() => fail(`No such file: ${file}`));
const size = info.size;
// Every part but the last must be the same size (R2), and there may be at most 10,000.
const partSize = Math.max(
  Number(env('MAP_UPLOAD_PART_MB', '256')) * MiB,
  Math.ceil(size / 9000 / MiB) * MiB,
);
const partCount = Math.max(1, Math.ceil(size / partSize));
const lengthOf = (n) => (n < partCount ? partSize : size - (partCount - 1) * partSize);

const stateFile = `${file}.upload.json`;
const target = { endpoint, bucket, key, size, mtimeMs: info.mtimeMs, partSize };
const done = new Map(); // part number → ETag

let uploadId = await resume();
if (!uploadId) {
  const created = await client.send(
    new CreateMultipartUploadCommand({
      Bucket: bucket,
      Key: key,
      ContentType: 'application/octet-stream',
    }),
  );
  uploadId = created.UploadId;
  await writeFile(
    stateFile,
    JSON.stringify({ ...target, uploadId, startedAt: new Date().toISOString() }, null, 2),
  );
  console.log(
    `Started a new upload to ${bucket}/${key}: ${partCount} parts of ${human(partSize)}.`,
  );
}

process.on('SIGINT', () => {
  console.log('\nStopped. Run the same command again to carry on from the parts already sent.');
  process.exit(130);
});

// Send the missing parts, a few at a time.
const todo = [];
for (let n = 1; n <= partCount; n++) if (!done.has(n)) todo.push(n);
const started = Date.now();
let sentBytes = 0;
const fh = await open(file, 'r');
try {
  await Promise.all(
    Array.from({ length: Math.min(concurrency, todo.length) }, async () => {
      for (let n = todo.shift(); n !== undefined; n = todo.shift()) {
        done.set(n, await sendPart(n));
        sentBytes += lengthOf(n);
        progress();
      }
    }),
  );
} catch (err) {
  console.error(`\nThe upload stopped: ${err.message ?? err}`);
  console.error('Run the same command again to carry on from the parts already sent.');
  process.exit(1);
} finally {
  await fh.close();
}

console.log('\nAll parts sent; joining them…');
await client.send(
  new CompleteMultipartUploadCommand({
    Bucket: bucket,
    Key: key,
    UploadId: uploadId,
    MultipartUpload: {
      Parts: [...done.entries()]
        .sort((a, b) => a[0] - b[0])
        .map(([PartNumber, ETag]) => ({ PartNumber, ETag })),
    },
  }),
);
const head = await client.send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
if (head.ContentLength !== size)
  fail(`${key} is ${head.ContentLength} bytes in the bucket, but the file is ${size}.`);
await rm(stateFile, { force: true });
console.log(`Uploaded ${bucket}/${key} (${human(size)}).`);

/** Picks up an earlier upload of this same file, if the bucket still has it. */
async function resume() {
  let saved;
  try {
    saved = JSON.parse(await readFile(stateFile, 'utf8'));
  } catch {
    return null;
  }
  const same = Object.entries(target).every(([k, v]) => saved[k] === v);
  if (!same) {
    console.log('An earlier upload was of a different file or bucket; starting again.');
    await abort(saved);
    return null;
  }
  try {
    let marker;
    do {
      const page = await client.send(
        new ListPartsCommand({
          Bucket: bucket,
          Key: key,
          UploadId: saved.uploadId,
          PartNumberMarker: marker,
        }),
      );
      for (const p of page.Parts ?? []) {
        if (p.PartNumber <= partCount && p.Size === lengthOf(p.PartNumber))
          done.set(p.PartNumber, p.ETag);
      }
      marker = page.IsTruncated ? page.NextPartNumberMarker : undefined;
    } while (marker);
  } catch (err) {
    if (err.name === 'NoSuchUpload' || err.$metadata?.httpStatusCode === 404) {
      console.log('The earlier upload has expired in the bucket; starting again.');
      return null;
    }
    throw err;
  }
  const have = [...done.keys()].reduce((sum, n) => sum + lengthOf(n), 0);
  console.log(
    `Carrying on the upload started ${saved.startedAt}: ${done.size} of ${partCount} parts (${human(have)}) already there.`,
  );
  return saved.uploadId;
}

async function abort(saved) {
  if (!saved.uploadId || saved.bucket !== bucket || saved.endpoint !== endpoint) return;
  await client
    .send(
      new AbortMultipartUploadCommand({ Bucket: bucket, Key: saved.key, UploadId: saved.uploadId }),
    )
    .catch(() => {});
}

/** Reads one part and sends it with its MD5, so the bucket rejects a damaged part. */
async function sendPart(n) {
  const length = lengthOf(n);
  const body = Buffer.alloc(length);
  const { bytesRead } = await fh.read(body, 0, length, (n - 1) * partSize);
  if (bytesRead !== length) throw new Error(`Couldn't read part ${n} of the file.`);
  const md5 = createHash('md5').update(body).digest('base64');
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await client.send(
        new UploadPartCommand({
          Bucket: bucket,
          Key: key,
          UploadId: uploadId,
          PartNumber: n,
          Body: body,
          ContentLength: length,
          ContentMD5: md5,
        }),
      );
      return res.ETag;
    } catch (err) {
      if (attempt >= 5) throw err;
      const wait = 5 * attempt;
      console.log(`\nPart ${n} failed (${err.message ?? err}); trying again in ${wait} s…`);
      await new Promise((r) => setTimeout(r, wait * 1000));
    }
  }
}

function progress() {
  const have = [...done.keys()].reduce((sum, n) => sum + lengthOf(n), 0);
  const rate = sentBytes / Math.max(1, (Date.now() - started) / 1000);
  const left = rate > 0 ? (size - have) / rate : 0;
  const line = `Part ${done.size}/${partCount} · ${human(have)} of ${human(size)} · ${human(rate)}/s · about ${duration(left)} left`;
  if (process.stdout.isTTY) process.stdout.write(`\r${line}\x1b[K`);
  else console.log(line);
}

function human(bytes) {
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let i = 0;
  while (bytes >= 1024 && i < units.length - 1) {
    bytes /= 1024;
    i++;
  }
  return `${bytes.toFixed(i ? 1 : 0)} ${units[i]}`;
}

function duration(seconds) {
  const h = Math.floor(seconds / 3600);
  const m = Math.round((seconds % 3600) / 60);
  return h ? `${h} h ${m} min` : `${m} min`;
}

function fail(message) {
  console.error(message);
  process.exit(1);
}
