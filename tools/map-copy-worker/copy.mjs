// Copies the world map file and the basemap fonts and sprites into the map data
// bucket through the temporary map-copy Worker (worker.js), so the data moves
// inside Cloudflare instead of through this machine (Deployment.md §3.2a).
//
// Usage: pnpm maps:copy <worker-url> [--assets-only]
//   e.g. pnpm maps:copy https://hamcomms-map-copy.example.workers.dev
//
// Reads the Worker's COPY_SECRET from data/maps/copy-secret (or MAP_COPY_SECRET),
// or asks for it (not echoed).
// MAP_BUILD picks a build such as 20261220.pmtiles (default: the latest).
// Progress is kept in data/maps/copy-state.json: if it stops, run the same
// command again and it carries on with the parts not yet copied. R2 drops an
// unfinished upload after about 7 days.
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { posix } from 'node:path';

const KEY = 'planet.pmtiles';
const PART = 256 * 1024 * 1024;
const CONCURRENCY = Math.max(1, Number(process.env.MAP_COPY_CONCURRENCY || 6));
const STATE_DIR = new URL('../../data/maps/', import.meta.url);
const STATE = new URL('copy-state.json', STATE_DIR);
const ASSETS = 'https://raw.githubusercontent.com/protomaps/basemaps-assets/main/';

const args = process.argv.slice(2);
const assetsOnly = args.includes('--assets-only');
let worker = args.find((a) => !a.startsWith('--')) ?? process.env.MAP_COPY_WORKER;
if (!worker) fail('Usage: pnpm maps:copy <worker-url> [--assets-only]');
if (!/^https?:\/\//.test(worker)) worker = `https://${worker}`;
worker = worker.replace(/\/+$/, '');
// The secret: MAP_COPY_SECRET, else data/maps/copy-secret (the same file given
// to `wrangler secret put`, so nothing is pasted), else asked for.
const SECRET_FILE = new URL('copy-secret', STATE_DIR);
const fromFile = !process.env.MAP_COPY_SECRET && existsSync(SECRET_FILE);
const secret = clean(
  process.env.MAP_COPY_SECRET ||
    (fromFile ? readFileSync(SECRET_FILE, 'utf8') : await askHidden('The Worker’s COPY_SECRET: ')),
);
if (!secret) fail('The secret is needed.');
console.log(
  `Secret read${fromFile ? ' from data/maps/copy-secret' : ''}: ${secret.length} characters ` +
    '(openssl rand -hex 32 makes 64).',
);

async function call(path, body, timeoutMs = 120_000) {
  const res = await fetch(`${worker}${path}`, {
    method: 'POST',
    headers: { authorization: `Bearer ${secret}`, 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const text = await res.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    // Cloudflare's own error pages are HTML (e.g. error 1102: the Worker ran out of CPU time).
    throw new Error(
      `HTTP ${res.status} from the Worker: ${text.replace(/\s+/g, ' ').slice(0, 200)}`,
    );
  }
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${data.error ?? text}`);
  return data;
}

async function retry(what, fn) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await fn();
    } catch (err) {
      const message = err?.name === 'TimeoutError' ? 'timed out' : (err?.message ?? String(err));
      if (/Not authorised/.test(message))
        throw new Error(
          `${what}: the Worker refused the secret` +
            (/no secret/.test(message) ? ' (it has none set)' : '') +
            '. Set it from the file with `pnpm maps:worker secret put COPY_SECRET < data/maps/copy-secret`, ' +
            'wait a few seconds, and run this again.',
          { cause: err },
        );
      if (attempt >= 5) throw new Error(`${what}: ${message}`, { cause: err });
      const wait = 5 * attempt;
      console.log(`\n${what} failed (${message}); trying again in ${wait} s…`);
      await new Promise((r) => setTimeout(r, wait * 1000));
    }
  }
}

if (!assetsOnly) await copyWorld();
await copyAssets();
console.log('\nDone. Now delete the Worker (pnpm maps:worker delete) and data/maps/copy-secret.');

// The world file, as a multipart upload copied part by part inside Cloudflare.
async function copyWorld() {
  let state = readState();
  if (!state) {
    const build = await findBuild();
    const { uploadId } = await retry('Starting the upload', () => call('/start', { key: KEY }));
    state = {
      ...build,
      key: KEY,
      partSize: PART,
      uploadId,
      parts: {},
      startedAt: new Date().toISOString(),
    };
    saveState(state);
    console.log(`Copying ${build.build} (${human(build.size)}) from Protomaps to ${KEY}.`);
  } else {
    console.log(
      `Carrying on the copy of ${state.build} started ${state.startedAt}: ` +
        `${Object.keys(state.parts).length} parts already copied.`,
    );
  }
  const count = Math.ceil(state.size / state.partSize);
  const url = `https://build.protomaps.com/${state.build}`;
  const todo = [];
  for (let n = 1; n <= count; n++) if (!state.parts[n]) todo.push(n);
  const started = Date.now();
  let copied = 0;
  await Promise.all(
    Array.from({ length: Math.min(CONCURRENCY, todo.length) }, async () => {
      for (let n = todo.shift(); n !== undefined; n = todo.shift()) {
        const start = (n - 1) * state.partSize;
        const end = Math.min(state.size, n * state.partSize) - 1;
        const { etag } = await retry(`Part ${n}`, () =>
          call(
            '/part',
            { key: KEY, uploadId: state.uploadId, partNumber: n, url, start, end },
            600_000,
          ),
        ).catch((err) => {
          console.error(`\n${err.message}`);
          if (/upload/i.test(err.message) && /not|exist|expired/i.test(err.message)) {
            console.error(
              'The upload may have expired: delete data/maps/copy-state.json and run again.',
            );
          } else {
            console.error('Run the same command again to carry on.');
          }
          process.exit(1);
        });
        state.parts[n] = etag;
        saveState(state);
        copied += end - start + 1;
        const done = Object.keys(state.parts).length;
        const rate = copied / Math.max(1, (Date.now() - started) / 1000);
        const left = rate ? (state.size - done * state.partSize) / rate : 0;
        line(
          `Part ${done}/${count} · ${human(rate)}/s · about ${duration(Math.max(0, left))} left`,
        );
      }
    }),
  );
  console.log('\nAll parts copied; joining them…');
  const parts = Object.entries(state.parts)
    .map(([n, etag]) => ({ partNumber: Number(n), etag }))
    .sort((a, b) => a.partNumber - b.partNumber);
  const { size } = await retry('Joining the parts', () =>
    call('/complete', { key: KEY, uploadId: state.uploadId, parts }, 600_000),
  );
  if (size !== state.size)
    fail(`${KEY} is ${size} bytes in the bucket, but the build is ${state.size}.`);
  rmSync(STATE, { force: true });
  console.log(`Copied ${KEY} (${human(size)}).`);
}

async function findBuild() {
  const res = await fetch('https://build-metadata.protomaps.dev/builds.json');
  if (!res.ok) fail(`Couldn't read Protomaps' list of builds (HTTP ${res.status}).`);
  const builds = await res.json();
  const want = process.env.MAP_BUILD;
  const b = want ? builds.find((x) => x.key === want) : builds.at(-1);
  if (!b) fail(`No such build: ${want}`);
  return { build: b.key, size: b.size };
}

// The fonts and sprites, one file each (about 1,000 small files).
async function copyAssets() {
  console.log('Copying the fonts and sprites (protomaps/basemaps-assets)…');
  const res = await fetch(
    'https://api.github.com/repos/protomaps/basemaps-assets/git/trees/main?recursive=1',
  );
  if (!res.ok) fail(`Couldn't list protomaps/basemaps-assets (HTTP ${res.status}).`);
  const files = (await res.json()).tree.filter(
    (x) => x.type === 'blob' && /^(fonts|sprites)\//.test(x.path),
  );
  const raw = (path) => ASSETS + path.split('/').map(encodeURIComponent).join('/');
  // A symbolic link's raw content is the path it points to: copy that file instead.
  const jobs = await pool(files, 16, async (f) => {
    if (f.mode !== '120000') return { key: f.path, url: raw(f.path) };
    const target = (await (await fetch(raw(f.path))).text()).trim();
    return { key: f.path, url: raw(posix.normalize(posix.join(posix.dirname(f.path), target))) };
  });
  let done = 0;
  await pool(jobs, 16, async (job) => {
    await retry(job.key, () => call('/put', job));
    line(`${++done}/${jobs.length} files`);
  });
  console.log();
}

async function pool(items, size, fn) {
  const out = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(size, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i]);
      }
    }),
  );
  return out;
}

function readState() {
  try {
    return JSON.parse(readFileSync(STATE, 'utf8'));
  } catch {
    return null;
  }
}

function saveState(state) {
  mkdirSync(STATE_DIR, { recursive: true });
  writeFileSync(STATE, JSON.stringify(state, null, 2));
}

function line(text) {
  if (process.stdout.isTTY) process.stdout.write(`\r${text}\x1b[K`);
  else console.log(text);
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

/**
 * Drops what a terminal may add around pasted text: bracketed-paste markers
 * (ESC [200~ … ESC [201~), other escape sequences, control characters and
 * surrounding spaces or quotes.
 */
function clean(value) {
  // eslint-disable-next-line no-control-regex -- stripping them is the point
  const escapes = /\x1b\[[0-9;]*[~A-Za-z]/g;
  // eslint-disable-next-line no-control-regex
  const controls = /[\x00-\x1f\x7f]/g;
  return value
    .replace(escapes, '')
    .replace(controls, '')
    .trim()
    .replace(/^(['"])(.*)\1$/, '$2');
}

/** Reads a line without echoing it. */
function askHidden(prompt) {
  return new Promise((resolve) => {
    const { stdin, stdout } = process;
    if (!stdin.isTTY) fail('Set MAP_COPY_SECRET, or run this in a terminal.');
    stdout.write(prompt);
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding('utf8');
    let value = '';
    const onData = (chunk) => {
      for (const ch of chunk) {
        if (ch === '\u0003') process.exit(130);
        if (ch === '\r' || ch === '\n') {
          stdin.setRawMode(false);
          stdin.pause();
          stdin.off('data', onData);
          stdout.write('\n');
          return resolve(value);
        }
        if (ch === '\u007f' || ch === '\b') value = value.slice(0, -1);
        else value += ch;
      }
    };
    stdin.on('data', onData);
  });
}

function fail(message) {
  console.error(message);
  process.exit(1);
}
