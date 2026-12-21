import fastifyStatic from '@fastify/static';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { resolveFromRoot, type Config } from '../config.ts';
import { isBadRange, S3Objects } from '../storage/s3.ts';

/** Where the browser finds the map data, when maps are on (TR-13.13). */
export interface MapSource {
  /** The PMTiles file, absolute or from the site's root. */
  tilesUrl: string;
  /** The folder holding `fonts/` and `sprites/`, without a trailing slash. */
  assetsUrl: string;
}

/** Local map data is served from here (outside /api/v1: it's public data, not the API). */
export const MAP_DATA_PREFIX = '/api/map-data/';

/** True when the app passes map data through from a private bucket. */
const fromBucket = (config: Config) => !config.MAP_TILES_URL && Boolean(config.MAP_TILES_S3_BUCKET);

/** The local tile file, when it is configured and exists. */
function localTiles(config: Config): string | null {
  if (!config.MAP_TILES_FILE || config.MAP_TILES_URL || fromBucket(config)) return null;
  const file = resolveFromRoot(config.MAP_TILES_FILE);
  return existsSync(file) ? file : null;
}

/**
 * The map data this deployment uses: a public bucket's address, or the app's
 * own address for data it passes through from a private bucket or serves from
 * a local file; null when maps are off (NFR-1.10).
 */
export function mapSource(config: Config): MapSource | null {
  if (config.MAP_TILES_URL) {
    const url = new URL(config.MAP_TILES_URL);
    return { tilesUrl: url.href, assetsUrl: new URL('.', url).href.replace(/\/$/, '') };
  }
  const name = fromBucket(config)
    ? config.MAP_TILES_S3_KEY
    : localTiles(config) && path.basename(localTiles(config)!);
  if (!name) return null;
  return {
    tilesUrl: `${MAP_DATA_PREFIX}${encodeURIComponent(name)}`,
    assetsUrl: MAP_DATA_PREFIX.replace(/\/$/, ''),
  };
}

/** Only the tile file and the fonts and sprites beside it; no other names, no `..`. */
export function isMapDataPath(pathname: string, tilesName: string): boolean {
  if (pathname === tilesName) return true;
  const parts = pathname.split('/');
  return (
    (parts[0] === 'fonts' || parts[0] === 'sprites') &&
    parts.length >= 2 &&
    parts.every((p) => p !== '' && p !== '.' && p !== '..' && !p.includes('\\'))
  );
}

/**
 * TR-13.16: map data serves maps on the deployment's own pages, not bulk
 * downloads through it (which would use its bandwidth).
 */
export interface MapDataLimits {
  /** The longest single range the tile file answers. */
  maxRangeBytes: number;
  /** Map data requests per network address per minute. */
  requestsPerMinute: number;
  /** Map data bytes sent to one network address per hour. */
  bytesPerHour: number;
}

export const MAP_DATA_LIMITS: MapDataLimits = {
  maxRangeBytes: 4 * 1024 * 1024,
  requestsPerMinute: 1200,
  bytesPerHour: 1024 ** 3,
};

const MINUTE = 60_000;
const HOUR = 3_600_000;

/**
 * Counts map data requests and bytes per network address in fixed windows, in
 * memory (one count per app process).
 */
export class MapDataMeter {
  private readonly addresses = new Map<
    string,
    { minute: number; requests: number; hour: number; bytes: number }
  >();
  private swept = 0;

  constructor(
    private readonly limits: MapDataLimits,
    private readonly now: () => number = Date.now,
  ) {}

  /** Counts a request; returns 0 when it may go ahead, else the seconds to wait. */
  admit(address: string): number {
    const t = this.now();
    const minute = Math.floor(t / MINUTE);
    const hour = Math.floor(t / HOUR);
    if (t - this.swept > MINUTE) {
      // Forget addresses with nothing counted in the current windows.
      for (const [key, w] of this.addresses)
        if (w.hour !== hour && w.minute !== minute) this.addresses.delete(key);
      this.swept = t;
    }
    let w = this.addresses.get(address);
    if (!w) {
      w = { minute, requests: 0, hour, bytes: 0 };
      this.addresses.set(address, w);
    }
    if (w.minute !== minute) Object.assign(w, { minute, requests: 0 });
    if (w.hour !== hour) Object.assign(w, { hour, bytes: 0 });
    if (w.bytes >= this.limits.bytesPerHour) return Math.ceil(((hour + 1) * HOUR - t) / 1000);
    if (w.requests >= this.limits.requestsPerMinute)
      return Math.ceil(((minute + 1) * MINUTE - t) / 1000);
    w.requests++;
    return 0;
  }

  /** Adds an answer's length to the address's bytes this hour. */
  sent(address: string, bytes: number) {
    const w = this.addresses.get(address);
    if (w && Number.isFinite(bytes) && bytes > 0) w.bytes += bytes;
  }
}

/** The path under the map data prefix, decoded; null when it can't be. */
function mapDataPath(request: FastifyRequest): string | null {
  const pathname = request.url.split('?')[0]!.slice(MAP_DATA_PREFIX.length);
  try {
    return decodeURIComponent(pathname);
  } catch {
    return null;
  }
}

const refuse = (reply: FastifyReply, status: number, code: string, message: string) =>
  reply.code(status).send({ error: { code, message } });

/**
 * Registers map data routes in their own scope, behind the limits of TR-13.16:
 * the tile file only in single closed ranges up to `maxRangeBytes`, and each
 * address's requests a minute and bytes an hour.
 */
async function withLimits(
  app: FastifyInstance,
  tilesName: string,
  limits: MapDataLimits,
  register: (scope: FastifyInstance) => Promise<void>,
) {
  const meter = new MapDataMeter(limits);
  await app.register(async (scope) => {
    scope.addHook('onRequest', async (request, reply) => {
      const wait = meter.admit(request.ip);
      if (wait > 0) {
        reply.header('retry-after', String(wait));
        return refuse(
          reply,
          429,
          'MAP_DATA_LIMIT',
          'Too much map data for this address just now. Try again later.',
        );
      }
      if (mapDataPath(request) !== tilesName) return;
      const match = /^bytes=(\d+)-(\d+)$/.exec(request.headers.range ?? '');
      const length = match ? Number(match[2]) - Number(match[1]) + 1 : 0;
      if (!match || length < 1 || length > limits.maxRangeBytes)
        return refuse(
          reply,
          416,
          'BAD_RANGE',
          `The map file is sent only in single pieces of at most ${limits.maxRangeBytes / 1024 / 1024} MiB.`,
        );
    });
    scope.addHook('onResponse', async (request, reply) => {
      meter.sent(request.ip, Number(reply.getHeader('content-length')));
    });
    await register(scope);
  });
}

const TYPES: Record<string, string> = {
  '.pmtiles': 'application/octet-stream',
  '.pbf': 'application/x-protobuf',
  '.json': 'application/json',
  '.png': 'image/png',
};

/**
 * Passes map data through from a private bucket, range requests included, so
 * browsers load it from the app's own domain (TR-13.13, NFR-2.10). Map data
 * is public, so no sign-in is needed; it may be cached for a day.
 */
const mapBucket = (config: Config) =>
  new S3Objects({
    endpoint: config.MAP_TILES_S3_ENDPOINT!,
    region: config.MAP_TILES_S3_REGION,
    bucket: config.MAP_TILES_S3_BUCKET!,
    accessKeyId: config.MAP_TILES_S3_ACCESS_KEY_ID!,
    secretAccessKey: config.MAP_TILES_S3_SECRET_ACCESS_KEY!,
  });

/**
 * FR-16.8: reads the map file's size in its bucket (one HEAD request), for the
 * R2 cost estimate; null when map data doesn't come from a bucket.
 */
export function mapFileSize(config: Config): (() => Promise<number | null>) | null {
  if (!fromBucket(config)) return null;
  const objects = mapBucket(config);
  return () => objects.size(config.MAP_TILES_S3_KEY);
}

async function registerBucketPassThrough(
  app: FastifyInstance,
  config: Config,
  limits: MapDataLimits,
) {
  const objects = mapBucket(config);
  const tilesName = config.MAP_TILES_S3_KEY;
  await withLimits(app, tilesName, limits, async (scope) => {
    scope.get(`${MAP_DATA_PREFIX}*`, async (request, reply) => {
      const pathname = (request.params as { '*': string })['*'];
      if (!isMapDataPath(pathname, tilesName)) return reply.callNotFound();
      const range = request.headers.range;
      // Only single byte ranges, as the map library asks for.
      if (range !== undefined && !/^bytes=\d+-\d*$/.test(range))
        return reply
          .code(416)
          .send({ error: { code: 'BAD_RANGE', message: 'Unsupported range.' } });
      let part;
      try {
        part = await objects.getRange(pathname, range);
      } catch (err) {
        if (isBadRange(err))
          return reply
            .code(416)
            .send({ error: { code: 'BAD_RANGE', message: 'Range not satisfiable.' } });
        throw err;
      }
      if (!part) return reply.callNotFound();
      reply
        .code(part.partial ? 206 : 200)
        .header('accept-ranges', 'bytes')
        .header('cache-control', 'public, max-age=86400')
        .header(
          'content-type',
          TYPES[path.extname(pathname)] ?? part.contentType ?? 'application/octet-stream',
        );
      if (part.contentLength !== null) reply.header('content-length', part.contentLength);
      if (part.contentRange) reply.header('content-range', part.contentRange);
      if (part.etag) reply.header('etag', part.etag);
      return reply.send(part.body);
    });
  });
}

/** The origin the page's CSP must allow to fetch map data from, if it's another site. */
export function mapConnectOrigin(config: Config): string | null {
  return config.MAP_TILES_URL ? new URL(config.MAP_TILES_URL).origin : null;
}

/**
 * Serves a local tile file with range requests, and its fonts and sprites,
 * and nothing else from that folder (TR-13.13).
 */
export async function registerMapData(
  app: FastifyInstance,
  config: Config,
  limits: MapDataLimits = MAP_DATA_LIMITS,
): Promise<void> {
  if (config.MAP_TILES_URL) return;
  if (fromBucket(config)) return registerBucketPassThrough(app, config, limits);
  if (!config.MAP_TILES_FILE) return;
  const file = localTiles(config);
  if (!file) {
    app.log.warn(
      { file: config.MAP_TILES_FILE },
      'MAP_TILES_FILE does not exist; maps are off (run pnpm maps:dev-tiles in development)',
    );
    return;
  }
  const name = `/${path.basename(file)}`;
  await withLimits(app, path.basename(file), limits, async (scope) => {
    await scope.register(fastifyStatic, {
      root: path.dirname(file),
      prefix: MAP_DATA_PREFIX,
      decorateReply: false,
      acceptRanges: true,
      index: false,
      list: false,
      dotfiles: 'deny',
      maxAge: '1d',
      allowedPath: (pathname) =>
        pathname === name || pathname.startsWith('/fonts/') || pathname.startsWith('/sprites/'),
    });
  });
}
