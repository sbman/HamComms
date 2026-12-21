import { zonedToUtc } from '@hamcomms/shared';
import { and, desc, eq, sql } from 'drizzle-orm';
import type { Database, DbOrTx } from './client.ts';
import {
  agreementAcceptances,
  agreements,
  assignments,
  gearCategories,
  helperGear,
  helpers,
  gearItems,
  organizationSettings,
  eventContacts,
  eventFrequencies,
  eventRequests,
  reports,
  eventRoles,
  clubApplications,
  invitationRequests,
  eventInvitations,
  eventTypes,
  events,
  groupMembers,
  groups,
  requestStations,
  stationGear,
  stations,
  users,
} from './schema/index.ts';

/** Names of the sample events. */
export const SAMPLE_EVENT = 'Ridgeline 100K';
/** A second event, run by another Event Administrator, with no Coordinator or Organizer. */
export const SECOND_EVENT = 'Canyon Rim 50';
/** An event that has already happened, for reports and history (Phase 9). */
export const PAST_EVENT = 'Desert Sky 50K';
/** Events of other kinds and countries (Phase 16): a parade, and an invite-only exercise. */
export const PARADE_EVENT = 'Harbour Lights Parade';
export const EXERCISE_EVENT = 'Coastal Comms Exercise';
/** A club members-only event (Phase 17). */
export const CLUB_EVENT = 'Club Field Day';
export const SAMPLE_EVENT_NAMES = [
  SAMPLE_EVENT,
  SECOND_EVENT,
  PAST_EVENT,
  PARADE_EVENT,
  EXERCISE_EVENT,
  CLUB_EVENT,
];
/** Sample groups (Phase 17): a verified club, an open team, and a team applying to be a club. */
export const CLUB_GROUP = 'Ridgeline Amateur Radio Club';
export const TEAM_GROUP = 'Front Range Volunteers';
export const APPLYING_GROUP = 'Canyon Valley ARC';
export const SAMPLE_GROUP_NAMES = [CLUB_GROUP, TEAM_GROUP, APPLYING_GROUP];

export interface SampleDataOptions {
  /** Domain of the sample people's email addresses. */
  emailDomain: string;
  /** Stored as every sample user's password hash. */
  passwordHash: string;
  /** First day of the main sample event (YYYY-MM-DD). */
  eventDate: string;
  secondEventDate: string;
  timeZone?: string;
}

const addDays = (date: string, days: number) =>
  new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

/**
 * Made-up people and events (placeholder callsigns and 555 numbers): the
 * development seed (TR-12.4) and the role preview's sample data (FR-1.13).
 * Expects empty tables apart from gear categories.
 */
export async function insertSampleData(
  db: DbOrTx,
  {
    emailDomain,
    passwordHash,
    eventDate,
    secondEventDate,
    timeZone = 'America/Denver',
  }: SampleDataOptions,
) {
  const email = (name: string) => `${name}@${emailDomain}`;
  const nextDay = addDays(eventDate, 1);
  // Event owners (FR-1.18): the events' Event Administrators, created first.
  const [eventAdmin1, eventAdmin2] = await db
    .insert(users)
    .values(
      [
        ['eventadmin1', 'Ellis Eventadmin', 'N1EVA', '(555) 010-0190'],
        ['eventadmin2', 'Rowan Eventadmin', 'N2EVB', '(555) 010-0191'],
      ].map(([who, fullName, callsign, mobilePhone]) => ({
        email: email(who!),
        passwordHash,
        kind: 'operator' as const,
        isEventAdmin: true,
        fullName: fullName!,
        callsign: callsign!,
        mobilePhone: mobilePhone!,
        contactSharing: true,
        tshirtSize: 'M',
      })),
    )
    .returning();
  // They have accepted the current agreement (FR-1.15); the sample schema gets a short one.
  let [agreement] = await db
    .select()
    .from(agreements)
    .where(eq(agreements.kind, 'event_admin'))
    .orderBy(sql`${agreements.version} DESC`)
    .limit(1);
  agreement ??= (
    await db
      .insert(agreements)
      .values({
        kind: 'event_admin',
        version: 1,
        body: '<p>Sample agreement: use volunteers’ details only for your events.</p>',
      })
      .returning()
  )[0];
  await db.insert(agreementAcceptances).values([
    { userId: eventAdmin1!.id, agreementId: agreement!.id },
    { userId: eventAdmin2!.id, agreementId: agreement!.id },
  ]);

  // Event types come from the migrations (FR-4.13).
  const types = await db.select().from(eventTypes);
  const typeId = (name: string) => {
    const found = types.find((t) => t.name === name);
    if (!found) throw new Error(`Event type "${name}" is missing; run pnpm db:migrate.`);
    return found.id;
  };
  const colorado = { countryCode: 'US', regionName: 'Colorado', regionCode: 'US-CO' };
  // FR-4.14: a county as well as the state, which can be very large.
  const clearCreek = { ...colorado, county: 'Clear Creek County', locality: 'Georgetown' };

  const [event] = await db
    .insert(events)
    .values({
      name: SAMPLE_EVENT,
      eventTypeId: typeId('Foot race'),
      location: 'Ridgeline Trailhead, Forest Road 42',
      latitude: 39.55,
      longitude: -105.78,
      ...clearCreek,
      ownerId: eventAdmin1!.id,
      startDate: eventDate,
      endDate: eventDate,
      timeZone,
      status: 'open',
      venue: 'Ridgeline Trailhead and county forest roads',
      trackingMethod: 'Paper bib logs, relayed to net control by voice',
      documentation:
        '<h2>Course</h2><p>A 100 km loop on forest roads and single-track, with seven aid stations. Net control is at the start/finish.</p><p>Frequencies are listed under Frequencies.</p>',
      guidelines:
        '<h2>Check-in</h2><p>Check in with net control by voice when you arrive and when you leave your station.</p><h3>What to wear</h3><p>Bright clothing and the safety vest from your kit.</p><ul><li>Log every runner’s bib number and time.</li><li>Report drops and medical issues to net control at once.</li></ul>',
    })
    .returning();
  if (!event) throw new Error('Sample event was not created.');
  await db.insert(events).values({
    name: SECOND_EVENT,
    ownerId: eventAdmin2!.id,
    eventTypeId: typeId('Bicycle ride'),
    location: 'Canyon Rim State Park visitor centre',
    latitude: 39.07,
    longitude: -108.55,
    ...colorado,
    county: 'Mesa County',
    startDate: secondEventDate,
    endDate: secondEventDate,
    timeZone,
    status: 'planned',
    venue: 'Canyon Rim State Park',
  });
  // Other kinds of event in other countries (FR-4.13, FR-4.14).
  await db.insert(events).values({
    name: PARADE_EVENT,
    ownerId: eventAdmin2!.id,
    eventTypeId: typeId('Parade'),
    startDate: addDays(secondEventDate, 30),
    endDate: addDays(secondEventDate, 30),
    timeZone: 'America/Vancouver',
    status: 'planned',
    venue: 'Harbour front',
    location: 'Waterfront Road, Vancouver',
    latitude: 49.29,
    longitude: -123.11,
    countryCode: 'CA',
    regionName: 'British Columbia',
    regionCode: 'CA-BC',
    county: 'Metro Vancouver',
    locality: 'Vancouver',
  });
  // FR-4.18: only the operators invited to it can see it.
  const [exercise] = await db
    .insert(events)
    .values({
      name: EXERCISE_EVENT,
      ownerId: eventAdmin1!.id,
      eventTypeId: typeId('Emergency exercise'),
      startDate: addDays(eventDate, 45),
      endDate: addDays(eventDate, 45),
      timeZone: 'Europe/London',
      status: 'open',
      visibility: 'invite',
      venue: 'County emergency centre',
      location: 'Truro, Cornwall',
      countryCode: 'GB',
      regionName: 'England',
      regionCode: 'GB-ENG',
      county: 'Cornwall',
      locality: 'Truro',
    })
    .returning();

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
    // More volunteers, so the sample event can be fully staffed (Phase 7).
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
  // FR-21.2: everyone has accepted the current terms of use, if any are installed.
  const [terms] = await db
    .select({ id: agreements.id })
    .from(agreements)
    .where(eq(agreements.kind, 'terms'))
    .orderBy(desc(agreements.version))
    .limit(1);
  if (terms) {
    // Every seeded account, including the Event Administrators made above.
    const everyone = await db
      .select({ id: users.id })
      .from(users)
      .where(sql`${users.email} LIKE ${`%@${emailDomain}`}`);
    await db
      .insert(agreementAcceptances)
      .values(everyone.map((u) => ({ userId: u.id, agreementId: terms.id })))
      .onConflictDoNothing();
  }
  // FR-7.11, FR-7.13: home locations (rounded, TR-4.13) for distance search;
  // some operators let Event Administrators find them.
  const homes: [string, string, number, number, string, boolean][] = [
    ['operator1', 'Golden, Colorado', 39.76, -105.22, 'Jefferson County', true],
    ['operator2', 'Idaho Springs, Colorado', 39.74, -105.51, 'Clear Creek County', true],
    ['operator3', 'Denver, Colorado', 39.74, -104.99, 'Denver County', false],
    ['operator4', 'Boulder, Colorado', 40.01, -105.27, 'Boulder County', true],
    ['operator5', 'Grand Junction, Colorado', 39.06, -108.55, 'Mesa County', true],
    ['coordinator', 'Evergreen, Colorado', 39.63, -105.32, 'Jefferson County', false],
  ];
  for (const [who, label, lat, lng, county, optIn] of homes) {
    const userId = byEmail.get(email(who));
    if (!userId) continue;
    await db
      .update(users)
      .set({
        homeLabel: label,
        homeLatitude: lat,
        homeLongitude: lng,
        homeCountryCode: 'US',
        homeRegionName: 'Colorado',
        homeCounty: county,
        operatorSearchOptIn: optIn,
      })
      .where(eq(users.id, userId));
  }
  // Parker is invited to the invite-only exercise (FR-4.20).
  await db.insert(eventInvitations).values({
    eventId: exercise!.id,
    userId: byEmail.get(email('operator1'))!,
    email: email('operator1'),
    invitedBy: eventAdmin1!.id,
  });
  // Groups (FR-17): a verified club run by Ellis, an open team run by Rowan, and a
  // team waiting for an Administrator to verify it as a club.
  const adminId = byEmail.get(email('admin'))!;
  const [club, team, applying] = await db
    .insert(groups)
    .values([
      {
        name: CLUB_GROUP,
        kind: 'club' as const,
        description: 'Amateur radio club serving events along the Front Range.',
        ...colorado,
        county: 'Clear Creek County',
        website: 'https://club.example.org',
        clubCallsign: 'N0RRC',
        verifiedAt: new Date(),
        verifiedBy: adminId,
      },
      {
        name: TEAM_GROUP,
        description: 'Volunteers who help at rides and parades. Anyone can join.',
        ...colorado,
        county: 'Jefferson County',
        joinPolicy: 'open' as const,
      },
      {
        name: APPLYING_GROUP,
        description: 'Waiting for its club application to be verified.',
        ...colorado,
        county: 'Mesa County',
      },
    ])
    .returning();
  const member = (groupId: string, who: string, role: 'member' | 'manager' = 'member') => ({
    groupId,
    userId: who.startsWith('eventadmin')
      ? (who === 'eventadmin1' ? eventAdmin1! : eventAdmin2!).id
      : byEmail.get(email(who))!,
    role,
  });
  await db
    .insert(groupMembers)
    .values([
      member(club!.id, 'eventadmin1', 'manager'),
      member(club!.id, 'operator1'),
      member(club!.id, 'operator2'),
      member(club!.id, 'coordinator'),
      member(team!.id, 'eventadmin2', 'manager'),
      member(team!.id, 'operator3'),
      member(team!.id, 'operator4'),
      member(applying!.id, 'eventadmin2', 'manager'),
    ]);
  await db.insert(clubApplications).values({
    groupId: applying!.id,
    applicantId: eventAdmin2!.id,
    clubName: APPLYING_GROUP,
    clubCallsign: 'N0CVA',
    website: 'https://cva.example.org',
    ...colorado,
    county: 'Mesa County',
    representativeName: 'Sam Secretary',
    representativeRole: 'Club secretary',
    representativeEmail: 'secretary@cva.example.org',
    representativePhone: '(555) 010-0199',
    note: 'We run the Canyon Rim 50 communications every year.',
  });
  // FR-18.6, FR-18.7: one request to join waiting for operator1 to vouch, and
  // one an Administrator needs to review.
  await db.insert(invitationRequests).values([
    {
      fullName: 'Quinn Newcomer',
      callsign: 'VE7NEW',
      email: email('requester1'),
      countryCode: 'CA',
      voucherCallsign: 'N2OPA',
      note: 'We worked the Harbour Lights Parade together.',
      status: 'vouching',
      confirmedAt: new Date(),
      licenceResult: 'not_checked',
      voucherId: byEmail.get(email('operator1'))!,
      voucherAskedAt: new Date(),
    },
    {
      fullName: 'Pat Volunteer',
      callsign: 'N0REQ',
      email: email('requester2'),
      countryCode: 'US',
      note: 'I help with our county’s parades.',
      status: 'review',
      confirmedAt: new Date(),
      licenceSource: 'callook',
      licenceResult: 'name_mismatch',
      licenceName: 'PATRICIA Q VOLUNTEER-SMITH',
    },
  ]);
  // FR-17.10, FR-4.19: the club's own field day, for its members only.
  await db.insert(events).values({
    name: CLUB_EVENT,
    ownerGroupId: club!.id,
    eventTypeId: typeId('Field day'),
    startDate: addDays(eventDate, 14),
    endDate: addDays(eventDate, 14),
    timeZone,
    status: 'open',
    visibility: 'group',
    visibleGroupId: club!.id,
    venue: 'Club station',
    ...clearCreek,
  });
  await db.insert(eventRoles).values([
    { userId: byEmail.get(email('coordinator'))!, eventId: event.id, role: 'coordinator' },
    { userId: byEmail.get(email('organizer'))!, eventId: event.id, role: 'organizer' },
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
  // A helper who isn't on HamComms (FR-11.8), kept by the club: placeholder details.
  const [helper] = await db
    .insert(helpers)
    .values({
      groupId: club!.id,
      fullName: 'Jordan Helper',
      callsign: 'N0HELP',
      mobilePhone: '(555) 010-0190',
      notes: 'Sets up the canopy and tables; not a licensed operator for voice traffic.',
      createdBy: eventAdmin1!.id,
    })
    .returning();
  await db.insert(helperGear).values({
    helperId: helper!.id,
    categoryId: categoryId('Battery'),
    description: 'Deep-cycle battery',
  });
  // Stations and their required gear (FR-5, FR-6) for the sample event, in event-local time.
  const at = (time: string) => zonedToUtc(time, event.timeZone);
  const sampleStations = [
    {
      number: 0,
      name: 'Net Control',
      location: 'Start/finish, trailhead pavilion',
      lat: 39.5503,
      lon: -105.7801,
      open: `${eventDate}T04:30`,
      close: `${nextDay}T02:00`,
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
      lat: 39.5712,
      lon: -105.7398,
      open: `${eventDate}T05:30`,
      close: `${eventDate}T09:00`,
      slots: 1,
      gear: [],
    },
    {
      number: 2,
      name: 'Ridge Top',
      location: 'Mile 18, end of forest road 42',
      lat: 39.5501,
      lon: -105.7821,
      open: `${eventDate}T07:00`,
      close: `${eventDate}T14:00`,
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
      lat: 39.5205,
      lon: -105.8104,
      open: `${eventDate}T09:00`,
      close: `${eventDate}T18:00`,
      slots: 2,
      gear: [['Tent / shelter', 1]],
    },
    {
      number: 4,
      name: 'Lookout',
      location: 'Mile 45, fire lookout tower',
      lat: 39.4987,
      lon: -105.7652,
      open: `${eventDate}T11:00`,
      close: `${eventDate}T22:00`,
      slots: 3,
      gear: [],
    },
    {
      number: 5,
      name: 'Last Chance',
      location: 'Mile 56',
      open: `${eventDate}T13:00`,
      close: `${nextDay}T01:00`,
      slots: 2,
      gear: [['First aid kit', 1]],
    },
  ] as const;
  const stationIds = new Map<string, string>();
  for (const st of sampleStations) {
    const [row] = await db
      .insert(stations)
      .values({
        eventId: event.id,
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
  await db.insert(eventContacts).values({
    eventId: event.id,
    name: 'Oakley Organizer',
    phone: '(555) 010-0190',
    email: email('organizer'),
    notes: 'Event director',
    userId: byEmail.get(email('organizer'))!,
  });

  // The communications plan (FR-4.12).
  await db.insert(eventFrequencies).values([
    {
      eventId: event.id,
      name: 'Course net',
      priority: 'primary',
      kind: 'simplex',
      mode: 'fm',
      frequencyHz: 146_520_000,
      notes: 'All stations. Check in with net control on arrival and departure.',
    },
    {
      eventId: event.id,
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
      eventId: event.id,
      name: 'Backup simplex',
      priority: 'backup',
      kind: 'simplex',
      mode: 'fm',
      frequencyHz: 446_000_000,
      notes: 'If the course net is busy or lost.',
    },
  ]);

  // Requests to work (FR-10) and a few assignments (FR-11), so the coverage screen has
  // something to show and the event can be fully staffed. operator1 and operator3 are
  // left without a request for the browser tests.
  const at24 = (time: string) => zonedToUtc(`${eventDate}T${time}`, event.timeZone);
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
      .insert(eventRequests)
      .values({
        eventId: event.id,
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
      eventId: event.id,
      stationId: stationIds.get(station)!,
      userId,
      startsAt: at(st.open),
      endsAt: at(st.close),
      assignedBy: coordinatorId,
    });
    await db
      .update(eventRequests)
      .set({ status: 'assigned' })
      .where(and(eq(eventRequests.eventId, event.id), eq(eventRequests.userId, userId)));
  }

  // An event eight weeks ago: staffed, not yet marked complete, with one report filed.
  const pastDate = new Date(Date.now() - 56 * 86_400_000).toISOString().slice(0, 10);
  const [past] = await db
    .insert(events)
    .values({
      name: PAST_EVENT,
      ownerId: eventAdmin1!.id,
      eventTypeId: typeId('Foot race'),
      location: 'Desert Sky Trailhead',
      countryCode: 'US',
      regionName: 'Utah',
      regionCode: 'US-UT',
      county: 'Washington County',
      startDate: pastDate,
      endDate: pastDate,
      timeZone,
      status: 'staffed',
      venue: 'Desert Sky Trailhead',
      trackingMethod: 'Paper bib logs',
    })
    .returning();
  await db
    .insert(eventRoles)
    .values({ userId: coordinatorId, eventId: past!.id, role: 'coordinator' });
  const pastAt = (time: string) => zonedToUtc(`${pastDate}T${time}`, past!.timeZone);
  const pastStations = await db
    .insert(stations)
    .values([
      {
        eventId: past!.id,
        number: 0,
        name: 'Net Control',
        opensAt: pastAt('05:00'),
        closesAt: pastAt('19:00'),
        slots: 1,
        isNetControl: true,
      },
      {
        eventId: past!.id,
        number: 1,
        name: 'Dry Wash',
        location: 'Mile 9',
        opensAt: pastAt('06:00'),
        closesAt: pastAt('12:00'),
        slots: 1,
      },
      {
        eventId: past!.id,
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
      eventId: past!.id,
      stationId: st.id,
      userId: byEmail.get(email(who))!,
      startsAt: st.opensAt,
      endsAt: st.closesAt,
      assignedBy: coordinatorId,
    });
  }
  const mesa = pastStations.find((x) => x.number === 2)!;
  await db.insert(reports).values({
    eventId: past!.id,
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

  return [...created, eventAdmin1!, eventAdmin2!];
}

/** The schema holding the role preview's sample data (FR-1.13); same tables as `public`. */
export const SAMPLE_SCHEMA = 'sample';
/** Sample people's email domain (reserved for examples, so nothing is ever delivered). */
export const SAMPLE_EMAIL_DOMAIN = 'example.com';
/** Refresh the sample data when it is older than this, so its events stay in the future. */
const SAMPLE_MAX_AGE_DAYS = 7;

/** Who a sample-data preview signs in as, by role. */
export const SAMPLE_PERSONAS = {
  operator: `operator2@${SAMPLE_EMAIL_DOMAIN}`,
  coordinator: `coordinator@${SAMPLE_EMAIL_DOMAIN}`,
  organizer: `organizer@${SAMPLE_EMAIL_DOMAIN}`,
  eventadmin: `eventadmin1@${SAMPLE_EMAIL_DOMAIN}`,
  admin: `admin@${SAMPLE_EMAIL_DOMAIN}`,
} as const;

/**
 * Creates the sample schema as a copy of every table in `public` (without
 * foreign keys; the data is replaced as a whole). Run by the owner role after
 * each migration, so the copy always matches the current schema.
 */
export async function buildSampleSchema(owner: Database, appRole?: string): Promise<void> {
  const s = sql.identifier(SAMPLE_SCHEMA);
  await owner.transaction(async (tx) => {
    await tx.execute(sql`DROP SCHEMA IF EXISTS ${s} CASCADE`);
    await tx.execute(sql`CREATE SCHEMA ${s}`);
    const { rows } = await tx.execute<{ tablename: string }>(
      sql`SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename`,
    );
    for (const { tablename } of rows) {
      const t = sql.identifier(tablename);
      await tx.execute(sql`CREATE TABLE ${s}.${t} (LIKE public.${t} INCLUDING ALL)`);
    }
    await tx.execute(sql`CREATE TABLE ${s}.sample_meta (seeded_at timestamptz NOT NULL)`);
    if (appRole) {
      const r = sql.identifier(appRole);
      await tx.execute(sql`GRANT USAGE ON SCHEMA ${s} TO ${r}`);
      await tx.execute(sql`GRANT ALL ON ALL TABLES IN SCHEMA ${s} TO ${r}`);
    }
  });
}

/**
 * Replaces the sample data with a fresh copy dated from today, if it is
 * missing or stale (or `force`). `sampleDb` must search the sample schema
 * first. Gear categories and organization settings are copied from the live
 * data, so the preview looks like this organization.
 */
export async function refreshSampleData(sampleDb: Database, { force = false } = {}) {
  await sampleDb.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext('hamcomms-sample-data'))`);
    const s = sql.identifier(SAMPLE_SCHEMA);
    const { rows: meta } = await tx.execute<{ fresh: boolean }>(
      sql`SELECT seeded_at > now() - make_interval(days => ${SAMPLE_MAX_AGE_DAYS}) AS fresh FROM ${s}.sample_meta`,
    );
    if (!force && meta[0]?.fresh) return;

    const { rows } = await tx.execute<{ tablename: string }>(
      sql`SELECT tablename FROM pg_tables WHERE schemaname = ${SAMPLE_SCHEMA}`,
    );
    await tx.execute(
      sql`TRUNCATE ${sql.join(
        rows.map((r) => sql`${s}.${sql.identifier(r.tablename)}`),
        sql`, `,
      )}`,
    );
    await tx.execute(sql`INSERT INTO ${s}.gear_categories SELECT * FROM public.gear_categories`);
    await tx.execute(sql`INSERT INTO ${s}.event_types SELECT * FROM public.event_types`);
    await tx.execute(sql`INSERT INTO ${s}.agreements SELECT * FROM public.agreements`);
    await tx.execute(
      sql`INSERT INTO ${s}.organization_settings SELECT * FROM public.organization_settings`,
    );
    const [settings] = await tx
      .select({ timeZone: organizationSettings.defaultTimeZone })
      .from(organizationSettings);
    const today = new Date().toISOString().slice(0, 10);
    await insertSampleData(tx, {
      emailDomain: SAMPLE_EMAIL_DOMAIN,
      // Not a valid hash: sample people can never sign in.
      passwordHash: '!sample',
      eventDate: addDays(today, 30),
      secondEventDate: addDays(today, 100),
      ...(settings ? { timeZone: settings.timeZone } : {}),
    });
    await tx.execute(sql`INSERT INTO ${s}.sample_meta VALUES (now())`);
  });
}
