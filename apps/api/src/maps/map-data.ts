import fastifyStatic from '@fastify/static';
import type { FastifyInstance } from 'fastify';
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
async function registerBucketPassThrough(app: FastifyInstance, config: Config) {
  const objects = new S3Objects({
    endpoint: config.MAP_TILES_S3_ENDPOINT!,
    region: config.MAP_TILES_S3_REGION,
    bucket: config.MAP_TILES_S3_BUCKET!,
    accessKeyId: config.MAP_TILES_S3_ACCESS_KEY_ID!,
    secretAccessKey: config.MAP_TILES_S3_SECRET_ACCESS_KEY!,
  });
  const tilesName = config.MAP_TILES_S3_KEY;
  app.get(`${MAP_DATA_PREFIX}*`, async (request, reply) => {
    const pathname = (request.params as { '*': string })['*'];
    if (!isMapDataPath(pathname, tilesName)) return reply.callNotFound();
    const range = request.headers.range;
    // Only single byte ranges, as the map library asks for.
    if (range !== undefined && !/^bytes=\d+-\d*$/.test(range))
      return reply.code(416).send({ error: { code: 'BAD_RANGE', message: 'Unsupported range.' } });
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
}

/** The origin the page's CSP must allow to fetch map data from, if it's another site. */
export function mapConnectOrigin(config: Config): string | null {
  return config.MAP_TILES_URL ? new URL(config.MAP_TILES_URL).origin : null;
}

/**
 * Serves a local tile file with range requests, and its fonts and sprites,
 * and nothing else from that folder (TR-13.13).
 */
export async function registerMapData(app: FastifyInstance, config: Config): Promise<void> {
  if (config.MAP_TILES_URL) return;
  if (fromBucket(config)) return registerBucketPassThrough(app, config);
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
  await app.register(fastifyStatic, {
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
}
