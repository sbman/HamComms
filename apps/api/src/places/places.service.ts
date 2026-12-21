import type { PlaceMatch } from '@hamcomms/shared';
import tzLookup from '@photostructure/tz-lookup';
import { and, eq, gt, sql } from 'drizzle-orm';
import type { Database } from '../db/client.ts';
import { geocodeCache, serviceThrottle, type CachedPlace } from '../db/schema/index.ts';
import { GeocoderUnavailable, type Geocoder } from './geocoder.ts';

/** Nominatim's usage policy: at most one request a second, for the whole application. */
const MIN_GAP_MS = 1000;
/** Don't queue a lookup behind more than this; ask the person to try again. */
const MAX_WAIT_MS = 10_000;
/** How long looked-up places are kept (TR-13.6). */
const CACHE_DAYS = 90;
const SERVICE = 'nominatim';

/** The same text, however it was typed, is one cache entry. */
export const normalizeQuery = (query: string) => query.trim().replace(/\s+/g, ' ').toLowerCase();

/** The IANA time zone at a point, to suggest for an event, or null at sea. */
export function timeZoneAt(latitude: number, longitude: number): string | null {
  try {
    return tzLookup(latitude, longitude);
  } catch {
    return null;
  }
}

/**
 * Reserves the next free one-second slot for a call to the service, shared by
 * every process through the database, and waits for it (TR-13.6).
 */
async function waitForSlot(db: Database): Promise<void> {
  const [row] = await db
    .insert(serviceThrottle)
    .values({ service: SERVICE, nextAt: sql`now() + ${`${MIN_GAP_MS} milliseconds`}::interval` })
    .onConflictDoUpdate({
      target: serviceThrottle.service,
      set: {
        nextAt: sql`greatest(${serviceThrottle.nextAt}, now()) + ${`${MIN_GAP_MS} milliseconds`}::interval`,
      },
      // Only reserve a slot that will be used: a refused lookup mustn't push
      // everyone else's further away.
      setWhere: sql`${serviceThrottle.nextAt} <= now() + ${`${MAX_WAIT_MS} milliseconds`}::interval`,
    })
    .returning({
      waitMs: sql<number>`extract(epoch from (${serviceThrottle.nextAt} - now())) * 1000 - ${MIN_GAP_MS}`,
    });
  if (!row) throw new GeocoderUnavailable('Place lookup is busy. Try again shortly.');
  const wait = Math.max(0, Number(row.waitMs));
  if (wait > MAX_WAIT_MS) throw new GeocoderUnavailable('Place lookup is busy. Try again shortly.');
  if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
}

/**
 * Looks a place up by text (TR-2.14): from the cache when the same text was
 * looked up recently, otherwise from the geocoder, one call a second at most.
 * Each match comes with the time zone at its point.
 */
export async function lookupPlaces(
  db: Database,
  geocoder: Geocoder,
  query: string,
): Promise<PlaceMatch[]> {
  const key = normalizeQuery(query);
  const [cached] = await db
    .select({ results: geocodeCache.results })
    .from(geocodeCache)
    .where(
      and(
        eq(geocodeCache.query, key),
        gt(geocodeCache.createdAt, sql`now() - make_interval(days => ${CACHE_DAYS})`),
      ),
    );
  let places: CachedPlace[];
  if (cached) {
    places = cached.results;
  } else {
    await waitForSlot(db);
    places = await geocoder.search(key);
    await db
      .insert(geocodeCache)
      .values({ query: key, results: places })
      .onConflictDoUpdate({
        target: geocodeCache.query,
        set: { results: places, createdAt: sql`now()` },
      });
  }
  return places.map(withTimeZone);
}

function withTimeZone(p: CachedPlace): PlaceMatch {
  return {
    ...p,
    county: p.county ?? null,
    locality: p.locality ?? null,
    timeZone: timeZoneAt(p.latitude, p.longitude),
  };
}

/**
 * Points within about 10 m share a cache entry. The key can't clash with a
 * text lookup's, which never starts with a space.
 */
export const reverseKey = (latitude: number, longitude: number) =>
  ` reverse ${latitude.toFixed(4)},${longitude.toFixed(4)}`;

/**
 * The address at a point chosen on a map (FR-4.25): asked for by the member,
 * never while a marker moves (TR-2.14); cached and limited like a text lookup
 * (TR-13.6). The match keeps the chosen point, not the address's own, so
 * using the address doesn't move the marker.
 */
export async function reversePlace(
  db: Database,
  geocoder: Geocoder,
  latitude: number,
  longitude: number,
): Promise<PlaceMatch | null> {
  const key = reverseKey(latitude, longitude);
  const [cached] = await db
    .select({ results: geocodeCache.results })
    .from(geocodeCache)
    .where(
      and(
        eq(geocodeCache.query, key),
        gt(geocodeCache.createdAt, sql`now() - make_interval(days => ${CACHE_DAYS})`),
      ),
    );
  let places: CachedPlace[];
  if (cached) {
    places = cached.results;
  } else {
    await waitForSlot(db);
    const place = await geocoder.reverse(latitude, longitude);
    places = place ? [place] : [];
    await db
      .insert(geocodeCache)
      .values({ query: key, results: places })
      .onConflictDoUpdate({
        target: geocodeCache.query,
        set: { results: places, createdAt: sql`now()` },
      });
  }
  const [place] = places;
  return place ? withTimeZone({ ...place, latitude, longitude }) : null;
}
