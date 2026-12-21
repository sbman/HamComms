import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  createTestApp,
  createUser,
  resetDatabase,
  signIn,
  type SignedIn,
  type TestContext,
} from '../../../test/helpers.ts';
import { sql } from 'drizzle-orm';
import { serviceThrottle, type CachedPlace } from '../../db/schema/index.ts';
import {
  createNominatimGeocoder,
  GeocoderUnavailable,
  type Geocoder,
} from '../../places/geocoder.ts';

const DENVER: CachedPlace = {
  label: 'Denver, Colorado, United States',
  latitude: 39.74,
  longitude: -104.99,
  countryCode: 'US',
  regionName: 'Colorado',
  regionCode: 'US-CO',
};

/** A fake geocoder that records when it was called. */
function fakeGeocoder(answer: () => CachedPlace[]) {
  const calls: { query: string; at: number }[] = [];
  const reverseCalls: [number, number][] = [];
  const geocoder: Geocoder = {
    search: async (query) => {
      calls.push({ query, at: Date.now() });
      return answer();
    },
    reverse: async (latitude, longitude) => {
      reverseCalls.push([latitude, longitude]);
      // Nothing at sea (east of 0°), an address on land.
      return longitude > 0 ? null : { ...DENVER, label: '1437 Bannock St, Denver' };
    },
  };
  return { geocoder, calls, reverseCalls };
}

describe('place lookup (TR-2.14, TR-13.6, TR-13.8)', () => {
  let t: TestContext;
  let as: SignedIn;
  const fake = fakeGeocoder(() => [DENVER]);

  beforeAll(async () => {
    t = await createTestApp({ geocoder: fake.geocoder });
  });
  afterAll(async () => t.close());
  beforeEach(async () => {
    await resetDatabase();
    fake.calls.length = 0;
    fake.reverseCalls.length = 0;
    as = await signIn(t.app, (await createUser(t.db)).email);
  });

  const lookup = (query: string, who: SignedIn | null = as) =>
    t.app.inject({
      method: 'POST',
      url: '/api/v1/places/lookup',
      headers: who?.headers ?? {},
      payload: { query },
    });

  it('TR-13.8 returns matches with their region and the time zone at the point', async () => {
    const res = await lookup('Denver');
    expect(res.statusCode).toBe(200);
    expect(res.json().places).toEqual([
      { ...DENVER, county: null, locality: null, timeZone: 'America/Denver' },
    ]);
    expect((await lookup('Denver', null)).statusCode).toBe(401);
  });

  const reverse = (latitude: number, longitude: number, who: SignedIn | null = as) =>
    t.app.inject({
      method: 'POST',
      url: '/api/v1/places/reverse',
      headers: who?.headers ?? {},
      payload: { latitude, longitude },
    });

  it('FR-4.25 finds the address at a chosen point, keeping the point itself', async () => {
    const res = await reverse(39.73928, -104.99031);
    expect(res.statusCode).toBe(200);
    expect(res.json().place).toEqual({
      ...DENVER,
      label: '1437 Bannock St, Denver',
      latitude: 39.73928,
      longitude: -104.99031,
      county: null,
      locality: null,
      timeZone: 'America/Denver',
    });
    expect((await reverse(39.7, -104.9, null)).statusCode).toBe(401);
    expect((await reverse(95, 0)).statusCode).toBe(400);
  });

  it('FR-4.25 answers null where there is no address, and caches points within about 10 m', async () => {
    expect((await reverse(10, 10)).json().place).toBeNull();
    await reverse(10.00001, 10.00002);
    await reverse(39.73928, -104.99031);
    await reverse(39.73931, -104.99034);
    expect(fake.reverseCalls).toEqual([
      [10, 10],
      [39.73928, -104.99031],
    ]);
    expect(fake.calls).toEqual([]);
  });

  it('FR-3.7 the reverse lookup while accepting an invitation needs a valid link', async () => {
    const res = await t.app.inject({
      method: 'POST',
      url: '/api/v1/places/reverse-for-invitation',
      payload: { latitude: 39.7, longitude: -104.9, token: 'not-a-token' },
    });
    expect(res.statusCode).toBe(404);
    expect(fake.reverseCalls).toEqual([]);
  });

  it('TR-13.6 caches results: the same text, however typed, is looked up once', async () => {
    await lookup('Denver');
    await lookup('  denver ');
    await lookup('DENVER');
    expect(fake.calls.map((c) => c.query)).toEqual(['denver']);
  });

  it('TR-13.6 keeps to one request a second for the whole application', async () => {
    await Promise.all(['Boulder', 'Golden', 'Aurora'].map((q) => lookup(q)));
    const times = fake.calls.map((c) => c.at).sort((a, b) => a - b);
    expect(times).toHaveLength(3);
    for (let i = 1; i < times.length; i++)
      expect(times[i]! - times[i - 1]!).toBeGreaterThanOrEqual(950);
  });

  it('TR-13.6 a refused lookup doesn’t push later ones further back', async () => {
    const later = sql`now() + interval '60 seconds'`;
    await t.db
      .insert(serviceThrottle)
      .values({ service: 'nominatim', nextAt: later })
      .onConflictDoUpdate({ target: serviceThrottle.service, set: { nextAt: later } });
    const [before] = await t.db.select().from(serviceThrottle);
    const res = await lookup('Busytown');
    expect(res.statusCode).toBe(503);
    const [after] = await t.db.select().from(serviceThrottle);
    expect(after!.nextAt).toEqual(before!.nextAt);
  });

  it('NFR-3.7 says so when the service is unavailable, so the region can be typed instead', async () => {
    const down = await createTestApp({
      geocoder: {
        search: () => Promise.reject(new GeocoderUnavailable('down')),
        reverse: () => Promise.reject(new GeocoderUnavailable('down')),
      },
    });
    const who = await signIn(down.app, (await createUser(down.db)).email);
    const res = await down.app.inject({
      method: 'POST',
      url: '/api/v1/places/lookup',
      headers: who.headers,
      payload: { query: 'Nowhere' },
    });
    expect(res.statusCode).toBe(503);
    expect(res.json().error.code).toBe('LOOKUP_UNAVAILABLE');
    const back = await down.app.inject({
      method: 'POST',
      url: '/api/v1/places/reverse',
      headers: who.headers,
      payload: { latitude: 1, longitude: 1 },
    });
    expect(back.statusCode).toBe(503);
    await down.close();
  });
});

describe('Nominatim geocoder (TR-13.6, TR-13.7)', () => {
  it('sends an identifying User-Agent and reads the region from the address details', async () => {
    const seen: { url: string; userAgent: string | null }[] = [];
    const original = globalThis.fetch;
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      seen.push({
        url: String(input),
        userAgent: new Headers(init?.headers).get('User-Agent'),
      });
      return Response.json([
        {
          lat: '50.26',
          lon: '-5.05',
          display_name: 'Truro, Cornwall, England, United Kingdom',
          address: {
            town: 'Truro',
            county: 'Cornwall',
            state: 'England',
            'ISO3166-2-lvl4': 'GB-ENG',
            country_code: 'gb',
          },
        },
      ]);
    }) as typeof fetch;
    try {
      const places = await createNominatimGeocoder(
        'https://nominatim.example.org',
        'https://hamcomms.example.org',
      ).search('truro');
      expect(places).toEqual([
        {
          label: 'Truro, Cornwall, England, United Kingdom',
          latitude: 50.26,
          longitude: -5.05,
          countryCode: 'GB',
          regionName: 'England',
          regionCode: 'GB-ENG',
          county: 'Cornwall',
          locality: 'Truro',
        },
      ]);
      expect(seen[0]!.url).toContain('https://nominatim.example.org/search?q=truro');
      expect(seen[0]!.url).toContain('addressdetails=1');
      expect(seen[0]!.userAgent).toBe('HamComms/2.0 (+https://hamcomms.example.org)');
    } finally {
      globalThis.fetch = original;
    }
  });

  it('NFR-3.7 treats nonsense replies as unavailable and drops results that don’t fit', async () => {
    const original = globalThis.fetch;
    let reply: () => Response = () => new Response('<html>busy</html>');
    globalThis.fetch = (async () => reply()) as typeof fetch;
    const geocoder = createNominatimGeocoder(
      'https://nominatim.example.org',
      'https://hamcomms.example.org',
    );
    try {
      await expect(geocoder.search('x')).rejects.toBeInstanceOf(GeocoderUnavailable);
      reply = () => Response.json({ error: 'nope' });
      await expect(geocoder.search('x')).rejects.toBeInstanceOf(GeocoderUnavailable);
      reply = () =>
        Response.json([
          { lat: 'north', lon: '0', display_name: 'Nowhere' },
          { lat: '95', lon: '0', display_name: 'Off the map' },
          null,
          {
            lat: '40',
            lon: '-105',
            display_name: 'Somewhere',
            address: { state: 42, county: 'Ok' },
          },
        ]);
      expect(await geocoder.search('x')).toEqual([
        expect.objectContaining({ label: 'Somewhere', regionName: null, county: 'Ok' }),
      ]);
    } finally {
      globalThis.fetch = original;
    }
  });

  it('FR-4.25 reverse: asks /reverse at the point, null where Nominatim finds nothing', async () => {
    const original = globalThis.fetch;
    const seen: string[] = [];
    let reply: () => Response = () =>
      Response.json({
        lat: '39.7393',
        lon: '-104.9903',
        display_name: '1437 Bannock St, Denver, Colorado, United States',
        address: { city: 'Denver', state: 'Colorado', country_code: 'us' },
      });
    globalThis.fetch = (async (input: string | URL | Request) => {
      seen.push(String(input));
      return reply();
    }) as typeof fetch;
    const geocoder = createNominatimGeocoder(
      'https://nominatim.example.org',
      'https://hamcomms.example.org',
    );
    try {
      expect(await geocoder.reverse(39.7393, -104.9903)).toEqual(
        expect.objectContaining({ locality: 'Denver', countryCode: 'US' }),
      );
      expect(seen[0]).toContain('https://nominatim.example.org/reverse?');
      expect(seen[0]).toContain('lat=39.739300');
      reply = () => Response.json({ error: 'Unable to geocode' });
      expect(await geocoder.reverse(0, 0)).toBeNull();
      reply = () => Response.json({ lat: 'x' });
      await expect(geocoder.reverse(0, 0)).rejects.toBeInstanceOf(GeocoderUnavailable);
    } finally {
      globalThis.fetch = original;
    }
  });
});
