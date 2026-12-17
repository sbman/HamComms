import { jsonb, pgTable, text } from 'drizzle-orm/pg-core';
import { timestamptz } from '../columns.ts';

/** A place found by a lookup (TR-13.6, TR-13.8). */
export interface CachedPlace {
  label: string;
  latitude: number;
  longitude: number;
  countryCode: string | null;
  regionName: string | null;
  regionCode: string | null;
  /** County or district; missing in entries cached before it was recorded. */
  county?: string | null;
  /** City, town or village. */
  locality?: string | null;
}

/**
 * Geocoding results, kept so the same text is never looked up twice in a
 * while (Nominatim usage policy, TR-13.6). Keyed by the normalized query.
 */
export const geocodeCache = pgTable('geocode_cache', {
  query: text().primaryKey(),
  results: jsonb().$type<CachedPlace[]>().notNull(),
  createdAt: timestamptz().notNull().defaultNow(),
});

/**
 * The next moment each outside service may be called (TR-13.6: at most one
 * Nominatim request a second for the whole application). Callers reserve a
 * slot atomically, then wait for it, so the limit holds across processes.
 */
export const serviceThrottle = pgTable('service_throttle', {
  service: text().primaryKey(),
  nextAt: timestamptz().notNull().defaultNow(),
});
