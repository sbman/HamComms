import { z } from 'zod';
import type { CachedPlace } from '../db/schema/index.ts';

/**
 * Finds places by text (TR-2.14, TR-13.6). Called only by `lookupPlaces`,
 * which caches results and keeps to the service's rate limit; tests use a fake.
 */
export interface Geocoder {
  /** Up to 5 matches, best first; throws `GeocoderUnavailable` when the service can't answer. */
  search(query: string): Promise<CachedPlace[]>;
}

export class GeocoderUnavailable extends Error {}

/** Lookups switched off (`GEOCODER_URL=off`): regions are entered by hand (NFR-3.7). */
export const noGeocoder: Geocoder = {
  search: () => Promise.reject(new GeocoderUnavailable('Place lookup is turned off.')),
};

/** One Nominatim result; results that don't fit are dropped (NFR-3.7). */
const nominatimResult = z.object({
  lat: z.coerce.number().min(-90).max(90),
  lon: z.coerce.number().min(-180).max(180),
  display_name: z.string().min(1).max(500),
  address: z.record(z.string(), z.unknown()).optional(),
});

/** The place's divisions from Nominatim's address details (TR-13.8). */
function region(raw: Record<string, unknown> = {}) {
  // Only short strings are kept; anything else is treated as missing.
  const address: Record<string, string | undefined> = {};
  for (const [key, value] of Object.entries(raw))
    if (typeof value === 'string' && value.length <= 200) address[key] = value;
  const code = address['ISO3166-2-lvl4'] ?? address['ISO3166-2-lvl3'] ?? null;
  const name = address.state ?? address.province ?? address.region ?? null;
  return {
    countryCode: address.country_code ? address.country_code.toUpperCase() : null,
    regionName: name,
    regionCode: code && /^[A-Z]{2}-[A-Z0-9]{1,3}$/.test(code) ? code : null,
    // FR-4.14: more specific than a state, which can be very large.
    county: address.county ?? address.state_district ?? null,
    locality: address.city ?? address.town ?? address.village ?? address.municipality ?? null,
  };
}

/**
 * Nominatim's `/search` (TR-13.6, TR-13.7): JSON with address details, an
 * identifying User-Agent, and a 10-second timeout.
 */
export function createNominatimGeocoder(baseUrl: string, appUrl: string): Geocoder {
  const userAgent = `HamComms/2.0 (+${appUrl})`;
  return {
    async search(query) {
      const url = new URL('/search', baseUrl);
      url.search = new URLSearchParams({
        q: query,
        format: 'jsonv2',
        addressdetails: '1',
        limit: '5',
      }).toString();
      let res: Response;
      try {
        res = await fetch(url, {
          headers: { 'User-Agent': userAgent, Accept: 'application/json' },
          signal: AbortSignal.timeout(10_000),
        });
      } catch (err) {
        throw new GeocoderUnavailable(`Place lookup failed: ${String(err)}`);
      }
      if (!res.ok) throw new GeocoderUnavailable(`Place lookup answered ${res.status}.`);
      let body: unknown;
      try {
        body = await res.json();
      } catch {
        throw new GeocoderUnavailable('Place lookup sent an unreadable reply.');
      }
      if (!Array.isArray(body))
        throw new GeocoderUnavailable('Place lookup sent an unexpected reply.');
      return body.slice(0, 5).flatMap((item) => {
        const r = nominatimResult.safeParse(item);
        if (!r.success) return [];
        return [
          {
            label: r.data.display_name,
            latitude: r.data.lat,
            longitude: r.data.lon,
            ...region(r.data.address),
          },
        ];
      });
    },
  };
}
