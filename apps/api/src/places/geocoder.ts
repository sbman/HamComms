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

interface NominatimResult {
  lat: string;
  lon: string;
  display_name: string;
  address?: Record<string, string | undefined>;
}

/** The place's divisions from Nominatim's address details (TR-13.8). */
function region(address: Record<string, string | undefined> = {}) {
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
      const results = (await res.json()) as NominatimResult[];
      return results.map((r) => ({
        label: r.display_name,
        latitude: Number(r.lat),
        longitude: Number(r.lon),
        ...region(r.address),
      }));
    },
  };
}
