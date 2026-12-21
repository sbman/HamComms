/* global FixedLengthStream -- a Workers runtime class */
// A temporary Cloudflare Worker that copies the world map file and the basemap
// fonts and sprites straight into the map data bucket, so the 140 GB never
// passes through the person's own connection (Deployment.md §3.2a). Driven by
// tools/map-copy-worker/copy.mjs; deploy it, run the copy, then delete it.
//
// Every request needs `Authorization: Bearer <COPY_SECRET>` (a Worker secret).
// It copies only from Protomaps' builds and the basemaps-assets repository,
// and writes only planet-style .pmtiles keys and fonts/ and sprites/.
//
//   POST /start     {key}                                   → {uploadId}
//   POST /part      {key, uploadId, partNumber, url, start, end} → {etag}
//   POST /complete  {key, uploadId, parts: [{partNumber, etag}]} → {size}
//   POST /abort     {key, uploadId}                         → {}
//   POST /put       {key, url}                              → {size}
//   POST /head      {key}                                   → {size} (null when missing)

const SOURCES = [
  'https://build.protomaps.com/',
  'https://raw.githubusercontent.com/protomaps/basemaps-assets/',
];
const TYPES = {
  '.pmtiles': 'application/octet-stream',
  '.pbf': 'application/x-protobuf',
  '.json': 'application/json',
  '.png': 'image/png',
  '.txt': 'text/plain; charset=utf-8',
};

const reply = (body, status = 200) => Response.json(body, { status });

function validKey(key) {
  if (typeof key !== 'string') return false;
  if (/^[\w.-]+\.pmtiles$/.test(key)) return true;
  const parts = key.split('/');
  return (
    (parts[0] === 'fonts' || parts[0] === 'sprites') &&
    parts.length > 1 &&
    parts.every((p) => p !== '' && p !== '.' && p !== '..' && !p.includes('\\'))
  );
}

const validSource = (url) => typeof url === 'string' && SOURCES.some((s) => url.startsWith(s));
const typeOf = (key) => TYPES[key.slice(key.lastIndexOf('.'))] ?? 'application/octet-stream';

/** Constant-time comparison of the bearer token with the secret. */
async function authorised(request, secret) {
  if (!secret) return false;
  const given = (request.headers.get('authorization') ?? '').trim();
  const enc = new TextEncoder();
  const [a, b] = await Promise.all([
    crypto.subtle.digest('SHA-256', enc.encode(given)),
    // Trimmed, in case a newline was stored with the secret.
    crypto.subtle.digest('SHA-256', enc.encode(`Bearer ${secret.trim()}`)),
  ]);
  return crypto.subtle.timingSafeEqual(a, b);
}

export default {
  async fetch(request, env) {
    if (request.method !== 'POST') return reply({ error: 'POST only' }, 405);
    if (!(await authorised(request, env.COPY_SECRET)))
      return reply(
        { error: env.COPY_SECRET ? 'Not authorised' : 'Not authorised: no secret is set' },
        401,
      );
    let body;
    try {
      body = await request.json();
    } catch {
      return reply({ error: 'Expected JSON' }, 400);
    }
    if (!validKey(body.key)) return reply({ error: 'That key is not allowed' }, 400);
    const { pathname } = new URL(request.url);
    try {
      switch (pathname) {
        case '/start': {
          const upload = await env.MAPS.createMultipartUpload(body.key, {
            httpMetadata: { contentType: typeOf(body.key) },
          });
          return reply({ uploadId: upload.uploadId });
        }
        case '/part': {
          const { uploadId, partNumber, url, start, end } = body;
          if (!validSource(url)) return reply({ error: 'That source is not allowed' }, 400);
          if (!Number.isInteger(start) || !Number.isInteger(end) || end < start)
            return reply({ error: 'Bad range' }, 400);
          const res = await fetch(url, { headers: { range: `bytes=${start}-${end}` } });
          const range = res.headers.get('content-range') ?? '';
          const length = end - start + 1;
          if (res.status !== 206 || !range.startsWith(`bytes ${start}-${end}/`)) {
            return reply({ error: `The source answered ${res.status} ${range}` }, 502);
          }
          // Streamed through without holding the part in memory.
          const { readable, writable } = new FixedLengthStream(length);
          const piping = res.body.pipeTo(writable);
          const upload = env.MAPS.resumeMultipartUpload(body.key, uploadId);
          const [part] = await Promise.all([upload.uploadPart(partNumber, readable), piping]);
          return reply({ etag: part.etag });
        }
        case '/complete': {
          const upload = env.MAPS.resumeMultipartUpload(body.key, body.uploadId);
          const object = await upload.complete(body.parts);
          return reply({ size: object.size });
        }
        case '/abort': {
          await env.MAPS.resumeMultipartUpload(body.key, body.uploadId).abort();
          return reply({});
        }
        case '/put': {
          if (!validSource(body.url)) return reply({ error: 'That source is not allowed' }, 400);
          const res = await fetch(body.url);
          if (!res.ok) return reply({ error: `The source answered ${res.status}` }, 502);
          const data = await res.arrayBuffer(); // small files only: fonts and sprites
          await env.MAPS.put(body.key, data, { httpMetadata: { contentType: typeOf(body.key) } });
          return reply({ size: data.byteLength });
        }
        case '/head': {
          const object = await env.MAPS.head(body.key);
          return reply({ size: object?.size ?? null });
        }
        default:
          return reply({ error: 'Not found' }, 404);
      }
    } catch (err) {
      // R2's message says what went wrong (e.g. an expired upload id).
      return reply({ error: String(err?.message ?? err) }, 500);
    }
  },
};
