// `pnpm db:seed`: development test data (TR-12.4). Safe to run repeatedly: it
// replaces the seeded users and sample race each time. Refuses to run in production.
import { zonedToUtc } from '@raceorg/shared';
import { and, eq, inArray, like, or } from 'drizzle-orm';
import { hashPassword } from '../auth/passwords.ts';
import { loadConfig, loadDotEnv } from '../config.ts';
import { closeDb, createDb } from '../db/client.ts';
import {
  assignments,
  files,
  gearCategories,
  gearItems,
  invitations,
  raceContacts,
  raceFrequencies,
  raceRequests,
  reports,
  raceRoles,
  races,
  requestStations,
  stationGear,
  stations,
  users,
} from '../db/schema/index.ts';
import { SEED_EMAIL_DOMAIN } from '../modules/dev/dev.routes.ts';
import { createStorage } from '../storage/storage.ts';

/** Every seeded user signs in with this password (development only). */
export const SEED_PASSWORD = 'radio-check-one-two';
const SAMPLE_RACE = 'Ridgeline 100K';
/** A second race with no Coordinator or Organizer, to show how race roles limit access. */
const SECOND_RACE = 'Canyon Rim 50';
/** A race that has already happened, for reports and history (Phase 9). */
const PAST_RACE = 'Desert Sky 50K';
/** Email domain the browser tests use for the people they invite. */
const E2E_EMAIL_DOMAIN = 'e2e.raceorg.test';

loadDotEnv();
const config = loadConfig();
if (config.NODE_ENV === 'production') {
  console.error('Refusing to seed test data in production.');
  process.exit(1);
}

const db = createDb(config.DATABASE_URL);
const email = (name: string) => `${name}@${SEED_EMAIL_DOMAIN}`;

try {
  // Remove seeded users, and accounts and invitations left by the browser tests (E2E_EMAIL_DOMAIN).
  await db.delete(users).where(like(users.email, `%@${SEED_EMAIL_DOMAIN}`));
  await db.delete(users).where(like(users.email, `%@${E2E_EMAIL_DOMAIN}`));
  await db.delete(invitations).where(like(invitations.email, `%@${E2E_EMAIL_DOMAIN}`));
  // The sample races, and races the browser tests create (named "E2E …"), with their files.
  const replaced = or(
    inArray(races.name, [SAMPLE_RACE, SECOND_RACE, PAST_RACE]),
    like(races.name, 'E2E %'),
  );
  const stored = await db
    .select({ key: files.storageKey })
    .from(files)
    .innerJoin(races, eq(races.id, files.raceId))
    .where(replaced);
  await db.delete(races).where(replaced);
  const storage = createStorage(config);
  for (const { key } of stored) await storage.delete(key);

  const [race] = await db
    .insert(races)
    .values({
      name: SAMPLE_RACE,
      startDate: '2027-06-14',
      endDate: '2027-06-14',
      timeZone: 'America/Denver',
      status: 'open',
      venue: 'Ridgeline Trailhead and county forest roads',
      trackingSystem: 'Paper bib logs, relayed to net control by voice',
      documentation:
        '<h2>Course</h2><p>A 100 km loop on forest roads and single-track, with seven aid stations. Net control is at the start/finish.</p><p>Frequencies are listed under Frequencies.</p>',
      guidelines:
        '<h2>Check-in</h2><p>Check in with net control by voice when you arrive and when you leave your station.</p><h3>What to wear</h3><p>Bright clothing and the safety vest from your kit.</p><ul><li>Log every runner’s bib number and time.</li><li>Report drops and medical issues to net control at once.</li></ul>',
    })
    .returning();
  if (!race) throw new Error('Sample race was not created.');
  await db.insert(races).values({
    name: SECOND_RACE,
    startDate: '2027-09-18',
    endDate: '2027-09-18',
    timeZone: 'America/Denver',
    status: 'planned',
    venue: 'Canyon Rim State Park',
  });

  const passwordHash = await hashPassword(SEED_PASSWORD);
  const people: {
    email: string;
    fullName: string;
    callsign?: string;
    kind?: 'operator' | 'organizer';
    isAdmin?: boolean;
    contactSharing?: boolean;
  }[] = [
    {
      email: email('admin'),
      fullName: 'Avery Admin',
      callsign: 'N0ADM',
      isAdmin: true,
      contactSharing: true,
    },
    {
      email: email('coordinator'),
      fullName: 'Casey Coordinator',
      callsign: 'N1CRD',
      contactSharing: true,
    },
    { email: email('organizer'), fullName: 'Oakley Organizer', kind: 'organizer' as const },
    {
      email: email('operator1'),
      fullName: 'Parker Operator',
      callsign: 'N2OPA',
      contactSharing: true,
    },
    {
      email: email('operator2'),
      fullName: 'Quinn Operator',
      callsign: 'N3OPB',
      contactSharing: false,
    },
    {
      email: email('operator3'),
      fullName: 'Riley Operator',
      callsign: 'N4OPC',
      contactSharing: true,
    },
    // More volunteers, so the sample race can be fully staffed (Phase 7).
    ...[
      ['Avery', 'N5OPD'],
      ['Blake', 'N6OPE'],
      ['Cameron', 'N7OPF'],
      ['Devon', 'N8OPG'],
      ['Emerson', 'N9OPH'],
      ['Finley', 'N0OPI'],
      ['Harper', 'K0OPJ'],
      ['Jordan', 'K1OPK'],
      ['Kendall', 'K2OPL'],
      ['Morgan', 'K3OPM'],
    ].map(([first, callsign], i) => ({
      email: email(`operator${i + 4}`),
      fullName: `${first} Volunteer`,
      callsign: callsign!,
      contactSharing: i % 2 === 0,
    })),
  ];

  const created = await db
    .insert(users)
    .values(
      people.map((p, i) => ({
        email: p.email,
        passwordHash,
        kind: p.kind ?? ('operator' as const),
        isAdmin: p.isAdmin ?? false,
        fullName: p.fullName,
        callsign: p.callsign ?? null,
        mobilePhone: p.kind === 'organizer' ? null : `(555) 010-01${String(i).padStart(2, '0')}`,
        contactSharing: p.contactSharing ?? false,
      })),
    )
    .returning();

  const byEmail = new Map(created.map((u) => [u.email, u.id]));
  await db.insert(raceRoles).values([
    { userId: byEmail.get(email('coordinator'))!, raceId: race.id, role: 'coordinator' },
    { userId: byEmail.get(email('organizer'))!, raceId: race.id, role: 'organizer' },
  ]);

  // Some gear and sizes, so the operator directory and its filters have data (FR-8.5).
  const categories = await db.select().from(gearCategories);
  const categoryId = (name: string) => {
    const found = categories.find((c) => c.name === name);
    if (!found) throw new Error(`Gear category "${name}" is missing; run pnpm db:migrate.`);
    return found.id;
  };
  const gear = [
    {
      who: 'operator1',
      category: 'VHF/UHF mobile radio',
      description: 'Dual-band mobile, 50 W',
      bandCodes: ['2m', '70cm'],
      modes: ['voice', 'aprs'],
      powerWatts: 50,
    },
    { who: 'operator1', category: 'Battery', description: '100 Ah LiFePO4' },
    {
      who: 'operator2',
      category: 'HF radio',
      description: 'HF transceiver, 100 W',
      bandCodes: ['80m', '40m', '20m', '15m', '10m'],
      modes: ['voice', 'digital'],
      powerWatts: 100,
    },
    { who: 'operator2', category: 'Generator', description: '2 kW inverter generator' },
    {
      who: 'operator3',
      category: 'Handheld radio',
      description: 'Dual-band handheld',
      quantity: 2,
      bandCodes: ['2m', '70cm'],
      modes: ['voice'],
      powerWatts: 5,
    },
    { who: 'coordinator', category: 'Computer', description: 'Laptop with logging software' },
  ];
  await db.insert(gearItems).values(
    gear.map((g) => ({
      userId: byEmail.get(email(g.who))!,
      categoryId: categoryId(g.category),
      description: g.description,
      quantity: g.quantity ?? 1,
      bandCodes: g.bandCodes ?? [],
      modes: g.modes ?? [],
      powerWatts: g.powerWatts ?? null,
    })),
  );
  // Stations and their required gear (FR-5, FR-6) for the sample race, in race-local time.
  const at = (time: string) => zonedToUtc(time, race.timeZone);
  const sampleStations = [
    {
      number: 0,
      name: 'Net Control',
      location: 'Start/finish, trailhead pavilion',
      open: '2027-06-14T04:30',
      close: '2027-06-15T02:00',
      slots: 2,
      gear: [
        ['HF radio', 1],
        ['Generator', 1],
      ],
    },
    {
      number: 1,
      name: 'Aspen Flats',
      location: 'Mile 6, forest road 120',
      open: '2027-06-14T05:30',
      close: '2027-06-14T09:00',
      slots: 1,
      gear: [],
    },
    {
      number: 2,
      name: 'Ridge Top',
      location: 'Mile 18, end of forest road 42',
      lat: 39.5501,
      lon: -105.7821,
      open: '2027-06-14T07:00',
      close: '2027-06-14T14:00',
      slots: 2,
      gear: [
        ['VHF/UHF mobile radio', 1],
        ['Battery', 2],
      ],
    },
    {
      number: 3,
      name: 'Beaver Pond',
      location: 'Mile 31',
      open: '2027-06-14T09:00',
      close: '2027-06-14T18:00',
      slots: 2,
      gear: [['Tent / shelter', 1]],
    },
    {
      number: 4,
      name: 'Lookout',
      location: 'Mile 45, fire lookout tower',
      open: '2027-06-14T11:00',
      close: '2027-06-14T22:00',
      slots: 3,
      gear: [],
    },
    {
      number: 5,
      name: 'Last Chance',
      location: 'Mile 56',
      open: '2027-06-14T13:00',
      close: '2027-06-15T01:00',
      slots: 2,
      gear: [['First aid kit', 1]],
    },
  ] as const;
  const stationIds = new Map<string, string>();
  for (const st of sampleStations) {
    const [row] = await db
      .insert(stations)
      .values({
        raceId: race.id,
        number: st.number,
        name: st.name,
        location: st.location,
        latitude: 'lat' in st ? st.lat : null,
        longitude: 'lon' in st ? st.lon : null,
        opensAt: at(st.open),
        closesAt: at(st.close),
        slots: st.slots,
        isNetControl: st.number === 0,
      })
      .returning();
    stationIds.set(st.name, row!.id);
    if (st.gear.length > 0)
      await db.insert(stationGear).values(
        st.gear.map(([category, quantity], sortOrder) => ({
          stationId: row!.id,
          categoryId: categoryId(category),
          quantity,
          sortOrder,
        })),
      );
  }
  await db.insert(raceContacts).values({
    raceId: race.id,
    name: 'Oakley Organizer',
    phone: '(555) 010-0190',
    email: email('organizer'),
    notes: 'Race director',
    userId: byEmail.get(email('organizer'))!,
  });

  // The communications plan (FR-4.12).
  await db.insert(raceFrequencies).values([
    {
      raceId: race.id,
      name: 'Course net',
      priority: 'primary',
      kind: 'simplex',
      mode: 'fm',
      frequencyHz: 146_520_000,
      notes: 'All stations. Check in with net control on arrival and departure.',
    },
    {
      raceId: race.id,
      name: 'County repeater',
      priority: 'secondary',
      kind: 'repeater',
      mode: 'fm',
      frequencyHz: 147_240_000,
      offsetHz: 600_000,
      toneMode: 'tone',
      ctcss: '100.0',
      callsign: 'N0RPT',
      notes: 'For stations that can’t reach net control on simplex (Ridge Top, Lookout).',
    },
    {
      raceId: race.id,
      name: 'Backup simplex',
      priority: 'backup',
      kind: 'simplex',
      mode: 'fm',
      frequencyHz: 446_000_000,
      notes: 'If the course net is busy or lost.',
    },
  ]);

  // Requests to work (FR-10) and a few assignments (FR-11), so the coverage screen has
  // something to show and the race can be fully staffed. operator1 and operator3 are
  // left without a request for the browser tests.
  const at24 = (time: string) => zonedToUtc(`2027-06-14T${time}`, race.timeZone);
  const sampleRequests: {
    who: string;
    stations: string[];
    anyStation?: boolean;
    availability?: 'available' | 'maybe' | 'not_available';
    window?: [string, string];
    notes?: string;
  }[] = [
    {
      who: 'operator2',
      stations: ['Ridge Top', 'Lookout'],
      anyStation: true,
      notes: 'Happy to take a high station; I have a 4x4.',
    },
    { who: 'operator4', stations: ['Net Control'] },
    { who: 'operator5', stations: ['Aspen Flats'], window: ['05:00', '10:00'] },
    { who: 'operator6', stations: ['Lookout', 'Last Chance'] },
    { who: 'operator7', stations: [], anyStation: true },
    { who: 'operator8', stations: ['Beaver Pond'], availability: 'maybe' },
    { who: 'operator9', stations: ['Lookout'], window: ['10:00', '23:00'] },
    { who: 'operator10', stations: ['Beaver Pond', 'Lookout'] },
    { who: 'operator11', stations: ['Last Chance'], anyStation: true },
    { who: 'operator12', stations: ['Net Control', 'Ridge Top'] },
    { who: 'operator13', stations: [], availability: 'not_available' },
  ];
  for (const r of sampleRequests) {
    const declined = r.availability === 'not_available';
    const [row] = await db
      .insert(raceRequests)
      .values({
        raceId: race.id,
        userId: byEmail.get(email(r.who))!,
        availability: r.availability ?? 'available',
        anyStation: !declined && (r.anyStation ?? false),
        availableFrom: r.window ? at24(r.window[0]) : null,
        availableUntil: r.window ? at24(r.window[1]) : null,
        notes: r.notes ?? null,
      })
      .returning();
    if (!declined && r.stations.length > 0)
      await db.insert(requestStations).values(
        r.stations.map((name, rank) => ({
          requestId: row!.id,
          stationId: stationIds.get(name)!,
          rank,
        })),
      );
  }
  const coordinatorId = byEmail.get(email('coordinator'))!;
  for (const [who, station] of [
    ['operator2', 'Ridge Top'],
    ['operator4', 'Net Control'],
    ['operator5', 'Aspen Flats'],
  ] as const) {
    const userId = byEmail.get(email(who))!;
    const st = sampleStations.find((x) => x.name === station)!;
    await db.insert(assignments).values({
      raceId: race.id,
      stationId: stationIds.get(station)!,
      userId,
      startsAt: at(st.open),
      endsAt: at(st.close),
      assignedBy: coordinatorId,
    });
    await db
      .update(raceRequests)
      .set({ status: 'assigned' })
      .where(and(eq(raceRequests.raceId, race.id), eq(raceRequests.userId, userId)));
  }

  // A race eight weeks ago: staffed, not yet marked complete, with one report filed.
  const pastDate = new Date(Date.now() - 56 * 86_400_000).toISOString().slice(0, 10);
  const [past] = await db
    .insert(races)
    .values({
      name: PAST_RACE,
      startDate: pastDate,
      endDate: pastDate,
      timeZone: 'America/Denver',
      status: 'staffed',
      venue: 'Desert Sky Trailhead',
      trackingSystem: 'Paper bib logs',
    })
    .returning();
  await db
    .insert(raceRoles)
    .values({ userId: coordinatorId, raceId: past!.id, role: 'coordinator' });
  const pastAt = (time: string) => zonedToUtc(`${pastDate}T${time}`, past!.timeZone);
  const pastStations = await db
    .insert(stations)
    .values([
      {
        raceId: past!.id,
        number: 0,
        name: 'Net Control',
        opensAt: pastAt('05:00'),
        closesAt: pastAt('19:00'),
        slots: 1,
        isNetControl: true,
      },
      {
        raceId: past!.id,
        number: 1,
        name: 'Dry Wash',
        location: 'Mile 9',
        opensAt: pastAt('06:00'),
        closesAt: pastAt('12:00'),
        slots: 1,
      },
      {
        raceId: past!.id,
        number: 2,
        name: 'Mesa Top',
        location: 'Mile 21',
        opensAt: pastAt('08:00'),
        closesAt: pastAt('16:00'),
        slots: 1,
      },
    ])
    .returning();
  for (const [who, number] of [
    ['coordinator', 0],
    ['operator1', 1],
    ['operator2', 2],
  ] as const) {
    const st = pastStations.find((x) => x.number === number)!;
    await db.insert(assignments).values({
      raceId: past!.id,
      stationId: st.id,
      userId: byEmail.get(email(who))!,
      startsAt: st.opensAt,
      endsAt: st.closesAt,
      assignedBy: coordinatorId,
    });
  }
  const mesa = pastStations.find((x) => x.number === 2)!;
  await db.insert(reports).values({
    raceId: past!.id,
    stationId: mesa.id,
    stationLabel: '02 Mesa Top',
    authorId: byEmail.get(email('operator2'))!,
    wentWell: 'Clear simplex path to net control from the north edge of the mesa.',
    issues: 'Wind made the canopy hard to keep up after noon; the battery ran low by 15:00.',
    recommendations: 'Bring sandbags for the canopy and a second battery.',
  });

  for (const [who, size] of [
    ['operator1', 'L'],
    ['operator2', 'XL'],
    ['operator3', 'M'],
    ['coordinator', 'M'],
    ['admin', 'L'],
  ]) {
    await db
      .update(users)
      .set({ tshirtSize: size })
      .where(eq(users.id, byEmail.get(email(who!))!));
  }

  console.log(
    `Seeded ${created.length} test users and the "${SAMPLE_RACE}", "${SECOND_RACE}" and "${PAST_RACE}" sample races.`,
  );
  console.log(`Sign in as any of them with password "${SEED_PASSWORD}":`);
  for (const u of created) console.log(`  ${u.email.padEnd(28)} ${u.fullName}`);
} finally {
  await closeDb(db);
}
