import { RACE_STATUSES, type RaceDetail, type RacePerson, type RaceSummary } from '@raceorg/shared';
import { and, asc, count, eq, inArray, isNull, sum } from 'drizzle-orm';
import { z } from 'zod';
import { can, type Actor } from '../../auth/permissions.ts';
import type { Database } from '../../db/client.ts';
import {
  raceContacts,
  raceRoles,
  races,
  stations,
  users,
  type Race,
} from '../../db/schema/index.ts';
import { forbidden, notFound } from '../../lib/errors.ts';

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
});

export const raceDetailSchema = raceSummarySchema.extend({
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
    manage: z.boolean(),
    administer: z.boolean(),
    linkOrganizers: z.boolean(),
  }),
});

/**
 * A race the actor may see (FR-4.9), or 404. Archived races are hidden until
 * the archive view arrives (Phase 10), so they read as not found.
 */
export async function loadRace(db: Database, actor: Actor, raceId: string): Promise<Race> {
  const [race] = await db
    .select()
    .from(races)
    .where(and(eq(races.id, raceId), isNull(races.archivedAt)));
  if (!race || !can.viewRace(actor, race.id)) throw notFound('Race not found.');
  return race;
}

/** A race the actor manages (FR-1.6, FR-4.2): its Coordinators and Administrators. */
export async function loadManagedRace(db: Database, actor: Actor, raceId: string) {
  const race = await loadRace(db, actor, raceId);
  if (!can.manageRace(actor, race.id)) throw forbidden();
  return race;
}

function myRoles(actor: Actor, raceId: string): RaceSummary['myRoles'] {
  return [
    ...(actor.coordinatorRaceIds.has(raceId) ? (['coordinator'] as const) : []),
    ...(actor.organizerRaceIds.has(raceId) ? (['organizer'] as const) : []),
  ];
}

async function stationTotals(db: Database, raceIds: string[]) {
  if (raceIds.length === 0) return new Map<string, { stations: number; slots: number }>();
  const rows = await db
    .select({ raceId: stations.raceId, stations: count(), slots: sum(stations.slots) })
    .from(stations)
    .where(inArray(stations.raceId, raceIds))
    .groupBy(stations.raceId);
  return new Map(
    rows.map((r) => [r.raceId, { stations: r.stations, slots: Number(r.slots ?? 0) }]),
  );
}

function toSummary(
  actor: Actor,
  race: Race,
  totals: Map<string, { stations: number; slots: number }>,
): RaceSummary {
  const t = totals.get(race.id);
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
  const totals = await stationTotals(
    db,
    rows.map((r) => r.id),
  );
  return rows.map((race) => toSummary(actor, race, totals));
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
  const totals = await stationTotals(db, [race.id]);
  const manage = can.manageRace(actor, race.id);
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
    ...toSummary(actor, race, totals),
    trackingSystem: race.trackingSystem,
    contacts,
    coordinators: await racePeople(db, actor, race.id, 'coordinator'),
    organizers: manage ? await racePeople(db, actor, race.id, 'organizer') : [],
    permissions: {
      manage,
      administer: can.administerRaces(actor),
      linkOrganizers: can.linkOrganizers(actor, race.id),
    },
  };
}

/**
 * Records that would be lost by deleting a race (FR-4.11). Assignments
 * (Phase 7) and after-action reports (Phase 9) add to this count.
 */
export async function raceHistoryCount(_db: Database, _raceId: string): Promise<number> {
  return 0;
}
