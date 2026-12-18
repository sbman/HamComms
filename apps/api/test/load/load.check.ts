import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createTestApp,
  createUser,
  eventTypeId,
  resetDatabase,
  signIn,
  type SignedIn,
  type TestContext,
} from '../helpers.ts';

/**
 * NFR-3.2: 5,000 members, 1,000 upcoming events, 250 people at once; event
 * searches within a second. Generated data in its own test database; run with
 * `pnpm test:load` (not part of `pnpm test`). Requests go through the app
 * in-process (no network), so this measures the API and the database.
 */
const MEMBERS = 5_000;
const EVENTS = 1_000;
const STATIONS_PER_EVENT = 8;
const REQUESTS_PER_EVENT = 15;
const GROUPS = 200;
const CONCURRENT = 250;
const SEARCH_BUDGET_MS = 1_000;

describe('load check (NFR-3.2)', () => {
  let t: TestContext;
  let member: SignedIn;
  let owner: SignedIn;
  let ownedEventId: string;
  let ownedStationId: string;
  const timings: { name: string; ms: number }[] = [];

  const timed = async (name: string, who: SignedIn | null, url: string) => {
    const started = performance.now();
    const res = await t.app.inject({ method: 'GET', url, headers: who?.headers ?? {} });
    const ms = performance.now() - started;
    timings.push({ name, ms });
    expect(res.statusCode, `${name}: ${res.body.slice(0, 200)}`).toBe(200);
    return { ms, body: res.json() };
  };

  beforeAll(async () => {
    t = await createTestApp();
    await resetDatabase();
    const typeId = await eventTypeId(t.db);
    const started = performance.now();
    // Members spread over the continental U.S., most with a home location; a
    // third opted in to the operator search.
    await t.db.execute(sql`
      INSERT INTO users (id, email, password_hash, kind, full_name, callsign,
        home_label, home_latitude, home_longitude, home_country_code, home_region_name,
        operator_search_opt_in, contact_sharing)
      SELECT gen_random_uuid(), 'load' || i || '@example.org', '!load', 'operator',
        'Load Member ' || i, 'N' || i || 'LD',
        CASE WHEN i % 5 <> 0 THEN 'Somewhere' END,
        CASE WHEN i % 5 <> 0 THEN round((30 + random() * 18)::numeric, 2) END,
        CASE WHEN i % 5 <> 0 THEN round((-122 + random() * 50)::numeric, 2) END,
        'US', 'Region ' || (i % 50), i % 3 = 0, i % 2 = 0
      FROM generate_series(1, ${MEMBERS}) AS i`);
    await t.db.execute(sql`
      INSERT INTO agreement_acceptances (user_id, agreement_id)
      SELECT u.id, a.id FROM users u CROSS JOIN agreements a
      WHERE a.kind = 'terms' ON CONFLICT DO NOTHING`);
    // Upcoming events over the next year, owned by members, most public.
    await t.db.execute(sql`
      INSERT INTO events (id, name, start_date, end_date, time_zone, status, event_type_id,
        latitude, longitude, country_code, region_name, county, visibility, owner_id)
      SELECT gen_random_uuid(), 'Load Event ' || i,
        current_date + (i % 365), current_date + (i % 365), 'America/Denver',
        (ARRAY['planned','open','open','staffed','draft'])[1 + i % 5], ${typeId},
        round((30 + random() * 18)::numeric, 4), round((-122 + random() * 50)::numeric, 4),
        'US', 'Region ' || (i % 50), 'County ' || (i % 300),
        (ARRAY['public','public','public','invite'])[1 + i % 4],
        (SELECT id FROM users WHERE email = 'load' || (1 + i % ${MEMBERS}) || '@example.org')
      FROM generate_series(1, ${EVENTS}) AS i`);
    await t.db.execute(sql`
      INSERT INTO stations (id, event_id, number, name, opens_at, closes_at, slots)
      SELECT gen_random_uuid(), e.id, n, 'Station ' || n,
        (e.start_date + time '06:00') AT TIME ZONE 'America/Denver',
        (e.start_date + time '14:00') AT TIME ZONE 'America/Denver', 1 + n % 3
      FROM events e CROSS JOIN generate_series(1, ${STATIONS_PER_EVENT}) AS n`);
    await t.db.execute(sql`
      INSERT INTO event_requests (id, event_id, user_id, availability, any_station)
      SELECT gen_random_uuid(), e.id, u.id, 'available', true
      FROM (SELECT id, row_number() OVER () AS r FROM events) e
      JOIN LATERAL (
        SELECT id FROM users WHERE kind = 'operator'
        ORDER BY md5(e.id::text || id::text) LIMIT ${REQUESTS_PER_EVENT}
      ) u ON true`);
    await t.db.execute(sql`
      INSERT INTO groups (id, name) SELECT gen_random_uuid(), 'Load Group ' || i
      FROM generate_series(1, ${GROUPS}) AS i`);
    await t.db.execute(sql`
      INSERT INTO group_members (group_id, user_id, role, status)
      SELECT g.id, u.id, 'member', 'active'
      FROM (SELECT id, row_number() OVER () AS r FROM groups) g
      JOIN (SELECT id, row_number() OVER () AS r FROM users) u ON u.r % ${GROUPS} = g.r - 1`);
    await t.db.execute(sql`ANALYZE`);
    console.log(`Generated data in ${Math.round(performance.now() - started)} ms`);

    const searcher = await createUser(t.db, { homeLatitude: 39.5, homeLongitude: -105.2 });
    // In a few groups, with requests of their own, like a typical member.
    await t.db.execute(sql`
      INSERT INTO group_members (group_id, user_id, role, status)
      SELECT id, ${searcher.id}, 'member', 'active' FROM groups LIMIT 3`);
    member = await signIn(t.app, searcher.email);
    const ownerUser = await createUser(t.db, {
      isEventAdmin: true,
      homeLatitude: 39.74,
      homeLongitude: -104.99,
    });
    owner = await signIn(t.app, ownerUser.email);
    const [own] = (
      await t.db.execute<{ id: string }>(sql`
        UPDATE events SET owner_id = ${ownerUser.id}, latitude = 39.74, longitude = -104.99
        WHERE id = (SELECT id FROM events WHERE status = 'open' LIMIT 1) RETURNING id`)
    ).rows;
    ownedEventId = own!.id;
    const [station] = (
      await t.db.execute<{ id: string }>(
        sql`SELECT id FROM stations WHERE event_id = ${ownedEventId} LIMIT 1`,
      )
    ).rows;
    ownedStationId = station!.id;
  }, 300_000);

  afterAll(async () => {
    console.table(timings.map((r) => ({ request: r.name, ms: Math.round(r.ms) })));
    await t.close();
  });

  it('NFR-3.2 event searches answer within a second', async () => {
    const searches: [string, string][] = [
      ['search: starting view', '/api/v1/events?sort=mine'],
      ['search: by date', '/api/v1/events'],
      ['search: within 150 km of home', '/api/v1/events?near=home&within=150&sort=distance'],
      ['search: open for requests', '/api/v1/events?open=true'],
      ['search: needs operators', '/api/v1/events?needsOperators=true'],
      ['search: region', '/api/v1/events?region=Region%207'],
    ];
    for (const [name, url] of searches) {
      await timed(`${name} (warm-up)`, member, url);
      const { ms } = await timed(name, member, url);
      expect(ms, name).toBeLessThan(SEARCH_BUDGET_MS);
    }
    const { ms } = await timed('public landing page', null, '/api/v1/public/events');
    expect(ms).toBeLessThan(SEARCH_BUDGET_MS);
  });

  it('NFR-3.2 an Event Administrator’s heavy screens stay quick with 5,000 members', async () => {
    const screens: [string, string][] = [
      ['operator search near an event', `/api/v1/operators/search?eventId=${ownedEventId}`],
      [
        'assignment candidates (every member)',
        `/api/v1/events/${ownedEventId}/stations/${ownedStationId}/candidates`,
      ],
      ['staffing', `/api/v1/events/${ownedEventId}/staffing`],
      ['group directory', '/api/v1/groups'],
    ];
    for (const [name, url] of screens) {
      await timed(`${name} (warm-up)`, owner, url);
      const { ms } = await timed(name, owner, url);
      expect(ms, name).toBeLessThan(2 * SEARCH_BUDGET_MS);
    }
  });

  it(`NFR-3.2 ${CONCURRENT} people searching at once`, async () => {
    const urls = [
      '/api/v1/events?sort=mine',
      '/api/v1/events?open=true',
      '/api/v1/events?near=home&within=150&sort=distance',
      '/api/v1/public/events',
    ];
    const started = performance.now();
    const results = await Promise.all(
      Array.from({ length: CONCURRENT }, async (_, i) => {
        const begun = performance.now();
        const res = await t.app.inject({
          method: 'GET',
          url: urls[i % urls.length]!,
          headers: member.headers,
        });
        return { status: res.statusCode, ms: performance.now() - begun };
      }),
    );
    const total = performance.now() - started;
    const sorted = results.map((r) => r.ms).sort((a, b) => a - b);
    const p95 = sorted[Math.floor(sorted.length * 0.95)]!;
    timings.push({ name: `${CONCURRENT} at once: all done`, ms: total });
    timings.push({ name: `${CONCURRENT} at once: 95th percentile`, ms: p95 });
    timings.push({ name: `${CONCURRENT} at once: median`, ms: sorted[sorted.length >> 1]! });
    expect(results.every((r) => r.status === 200)).toBe(true);
  });
});
