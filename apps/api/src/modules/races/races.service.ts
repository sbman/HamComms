import {
  AVAILABILITIES,
  RACE_STATUSES,
  REQUEST_STATUSES,
  type RaceDetail,
  type RacePerson,
  type RaceSummary,
} from '@raceorg/shared';
import { and, asc, count, eq, inArray, isNull, sum } from 'drizzle-orm';
import { z } from 'zod';
import { can, type Actor } from '../../auth/permissions.ts';
import type { Database } from '../../db/client.ts';
import {
  assignments,
  raceContacts,
  reports,
  raceRequests,
  raceRoles,
  races,
  stations,
  users,
  type Race,
} from '../../db/schema/index.ts';
import { AppError, forbidden, notFound } from '../../lib/errors.ts';

export const idParams = z.object({ id: z.uuid() });

const racePersonSchema = z.object({
  id: z.string(),
  fullName: z.string(),
  callsign: z.string().nullable(),
  email: z.string().optional(),
  mobilePhone: z.string().nullable().optional(),
});

export const raceSummarySchema = z.object({
  id: z.string(),
  name: z.string(),
  startDate: z.string(),
  endDate: z.string(),
  timeZone: z.string(),
  venue: z.string().nullable(),
  status: z.enum(RACE_STATUSES),
  stationCount: z.number(),
  slotCount: z.number(),
  myRoles: z.array(z.enum(['coordinator', 'organizer'])),
  myRequest: z
    .object({ status: z.enum(REQUEST_STATUSES), availability: z.enum(AVAILABILITIES) })
    .nullable(),
});

export const raceDetailSchema = raceSummarySchema.extend({
  archived: z.boolean(),
  trackingSystem: z.string().nullable(),
  contacts: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      phone: z.string().nullable(),
      email: z.string().nullable(),
      notes: z.string().nullable(),
      userId: z.string().nullable(),
    }),
  ),
  coordinators: z.array(racePersonSchema),
  organizers: z.array(racePersonSchema),
  permissions: z.object({
    viewStaffing: z.boolean(),
    viewTeam: z.boolean(),
    manage: z.boolean(),
    administer: z.boolean(),
    linkOrganizers: z.boolean(),
  }),
});

/**
 * A race the actor may see (FR-4.9), or 404. Archived races are hidden from
 * everyone but Administrators, who see them read-only (FR-15.4, FR-15.6).
 * Pass `write` for any change: an archived race refuses it.
 */
export async function loadRace(
  db: Database,
  actor: Actor,
  raceId: string,
  options: { write?: boolean } = {},
): Promise<Race> {
  const [race] = await db.select().from(races).where(eq(races.id, raceId));
  if (!race || !can.viewRace(actor, race.id)) throw notFound('Race not found.');
  if (race.archivedAt && !actor.isAdmin) throw notFound('Race not found.');
  if (race.archivedAt && options.write) throw archivedRace();
  return race;
}

/** FR-15.6: archived races are read-only until unarchived. */
export const archivedRace = () =>
  new AppError(409, 'RACE_ARCHIVED', 'This race is archived. Unarchive it to make changes.');

/** A race the actor manages (FR-1.6, FR-4.2), for making changes. */
export async function loadManagedRace(db: Database, actor: Actor, raceId: string) {
  const race = await loadRace(db, actor, raceId, { write: true });
  if (!can.manageRace(actor, race.id)) throw forbidden();
  return race;
}

function myRoles(actor: Actor, raceId: string): RaceSummary['myRoles'] {
  return [
    ...(actor.coordinatorRaceIds.has(raceId) ? (['coordinator'] as const) : []),
    ...(actor.organizerRaceIds.has(raceId) ? (['organizer'] as const) : []),
  ];
}

interface Extras {
  totals: Map<string, { stations: number; slots: number }>;
  requests: Map<string, NonNullable<RaceSummary['myRequest']>>;
}

/** Station totals for each race, and the actor's own request for each (FR-9.3). */
async function summaryExtras(db: Database, actor: Actor, raceIds: string[]): Promise<Extras> {
  const extras: Extras = { totals: new Map(), requests: new Map() };
  if (raceIds.length === 0) return extras;
  const totals = await db
    .select({ raceId: stations.raceId, stations: count(), slots: sum(stations.slots) })
    .from(stations)
    .where(inArray(stations.raceId, raceIds))
    .groupBy(stations.raceId);
  for (const r of totals)
    extras.totals.set(r.raceId, { stations: r.stations, slots: Number(r.slots ?? 0) });
  const requests = await db
    .select({
      raceId: raceRequests.raceId,
      status: raceRequests.status,
      availability: raceRequests.availability,
    })
    .from(raceRequests)
    .where(and(eq(raceRequests.userId, actor.userId), inArray(raceRequests.raceId, raceIds)));
  for (const { raceId, ...r } of requests) extras.requests.set(raceId, r);
  return extras;
}

function toSummary(actor: Actor, race: Race, extras: Extras): RaceSummary {
  const t = extras.totals.get(race.id);
  return {
    id: race.id,
    name: race.name,
    startDate: race.startDate,
    endDate: race.endDate,
    timeZone: race.timeZone,
    venue: race.venue,
    status: race.status,
    stationCount: t?.stations ?? 0,
    slotCount: t?.slots ?? 0,
    myRoles: myRoles(actor, race.id),
    myRequest: extras.requests.get(race.id) ?? null,
  };
}

/** Races the actor can see (FR-4.9), soonest first. */
export async function listRaces(db: Database, actor: Actor): Promise<RaceSummary[]> {
  const linked = [...actor.organizerRaceIds];
  if (actor.kind === 'organizer' && linked.length === 0) return [];
  const rows = await db
    .select()
    .from(races)
    .where(
      and(
        isNull(races.archivedAt),
        actor.kind === 'organizer' ? inArray(races.id, linked) : undefined,
      ),
    )
    .orderBy(asc(races.startDate), asc(races.name));
  const extras = await summaryExtras(
    db,
    actor,
    rows.map((r) => r.id),
  );
  return rows.map((race) => toSummary(actor, race, extras));
}

/** People holding a role in the race, with contact details as the viewer may see them. */
async function racePeople(
  db: Database,
  viewer: Actor,
  raceId: string,
  role: 'coordinator' | 'organizer',
): Promise<RacePerson[]> {
  const rows = await db
    .select({
      id: users.id,
      fullName: users.fullName,
      callsign: users.callsign,
      email: users.email,
      mobilePhone: users.mobilePhone,
      contactSharing: users.contactSharing,
    })
    .from(raceRoles)
    .innerJoin(users, eq(users.id, raceRoles.userId))
    .where(
      and(
        eq(raceRoles.raceId, raceId),
        eq(raceRoles.role, role),
        isNull(users.archivedAt),
        isNull(users.deactivatedAt),
      ),
    )
    .orderBy(asc(users.fullName));

  return rows.map((row) => {
    const person: RacePerson = { id: row.id, fullName: row.fullName, callsign: row.callsign };
    // Linked Race Organizers are shown only to race managers, who see how to reach them.
    const access =
      role === 'organizer'
        ? 'full'
        : can.seeContact(viewer, {
            id: row.id,
            contactSharing: row.contactSharing,
            workingRaceIds: [],
            assignedRaceIds: [],
            coordinatorRaceIds: [raceId],
          });
    if (access !== 'none') {
      person.email = row.email;
      person.mobilePhone = row.mobilePhone;
    }
    return person;
  });
}

/** Everything on the race page except stations and documents (FR-4.3–4.6, FR-1.5–1.11). */
export async function raceDetail(db: Database, actor: Actor, race: Race): Promise<RaceDetail> {
  const extras = await summaryExtras(db, actor, [race.id]);
  const archived = race.archivedAt !== null;
  const manage = can.manageRace(actor, race.id) && !archived;
  const contacts = await db
    .select({
      id: raceContacts.id,
      name: raceContacts.name,
      phone: raceContacts.phone,
      email: raceContacts.email,
      notes: raceContacts.notes,
      userId: raceContacts.userId,
    })
    .from(raceContacts)
    .where(eq(raceContacts.raceId, race.id))
    .orderBy(asc(raceContacts.createdAt));
  return {
    ...toSummary(actor, race, extras),
    trackingSystem: race.trackingSystem,
    archived,
    contacts,
    coordinators: await racePeople(db, actor, race.id, 'coordinator'),
    organizers: manage ? await racePeople(db, actor, race.id, 'organizer') : [],
    permissions: {
      manage,
      administer: can.administerRaces(actor),
      linkOrganizers: can.linkOrganizers(actor, race.id),
      viewStaffing: can.viewStaffing(actor, race.id) && !archived,
      viewTeam: can.viewTeam(actor, race.id),
    },
  };
}

/**
 * Records that would be lost by deleting a race (FR-4.11): assignments and
 * after-action reports.
 */
export async function raceHistoryCount(db: Database, raceId: string): Promise<number> {
  const [a] = await db
    .select({ total: count() })
    .from(assignments)
    .where(eq(assignments.raceId, raceId));
  const [r] = await db.select({ total: count() }).from(reports).where(eq(reports.raceId, raceId));
  return (a?.total ?? 0) + (r?.total ?? 0);
}
