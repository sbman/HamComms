import type { PreviewData, PreviewInfo, PreviewRole } from '@raceorg/shared';
import { and, eq, isNull } from 'drizzle-orm';
import type { Database } from '../db/client.ts';
import { SAMPLE_PERSONAS, SAMPLE_RACE } from '../db/sample-data.ts';
import { assignments, raceRoles, races, sessions, users, type User } from '../db/schema/index.ts';
import type { Actor } from './permissions.ts';

/** An Actor without the session it came from. */
export type ActorFields = Omit<Actor, 'sessionId' | 'csrfToken'>;

/** A user's roles and assignments, as an Actor. */
export async function actorFor(db: Database, user: User): Promise<ActorFields> {
  const roles = await db
    .select({ raceId: raceRoles.raceId, role: raceRoles.role })
    .from(raceRoles)
    .where(eq(raceRoles.userId, user.id));
  const assigned = await db
    .selectDistinct({ raceId: assignments.raceId })
    .from(assignments)
    .where(eq(assignments.userId, user.id));
  return {
    userId: user.id,
    email: user.email,
    fullName: user.fullName,
    callsign: user.callsign,
    kind: user.kind,
    isAdmin: user.isAdmin,
    contactSharing: user.contactSharing,
    themePreference: user.themePreference,
    coordinatorRaceIds: new Set(roles.filter((r) => r.role === 'coordinator').map((r) => r.raceId)),
    organizerRaceIds: new Set(roles.filter((r) => r.role === 'organizer').map((r) => r.raceId)),
    assignedRaceIds: assigned.map((a) => a.raceId),
  };
}

interface PreviewSession {
  previewRole: PreviewRole;
  previewData: PreviewData;
  previewRaceId: string | null;
}

/**
 * The Actor an Administrator's role preview acts as (FR-1.13), or null if
 * the preview can't continue (its race is gone or archived, or there is no
 * sample data).
 *
 * - Live data: the Administrator themselves, with only the previewed role's
 *   rights (never more than they already have).
 * - Sample data: one of the made-up people in the sample schema; every query
 *   in the request then runs against that schema (see `switchableDb`).
 */
export async function previewActor(
  db: Database,
  sampleDb: Database | undefined,
  admin: User,
  { previewRole: role, previewData: data, previewRaceId }: PreviewSession,
): Promise<ActorFields | null> {
  const administrator = { fullName: admin.fullName, callsign: admin.callsign };
  const info = (raceId: string | null, raceName: string | null): PreviewInfo => ({
    role,
    data,
    raceId,
    raceName,
    administrator,
  });

  if (data === 'sample') {
    if (!sampleDb) return null;
    const [person] = await sampleDb
      .select()
      .from(users)
      .where(eq(users.email, SAMPLE_PERSONAS[role]));
    if (!person) return null;
    const actor = await actorFor(sampleDb, person);
    let race: { id: string; name: string } | undefined;
    if (role === 'coordinator' || role === 'organizer') {
      [race] = await sampleDb
        .select({ id: races.id, name: races.name })
        .from(races)
        .where(eq(races.name, SAMPLE_RACE));
    }
    // Keep the Administrator's own theme rather than switching to the sample person's.
    return {
      ...actor,
      themePreference: admin.themePreference,
      preview: info(race?.id ?? null, race?.name ?? null),
    };
  }

  const own = await actorFor(db, admin);
  const none = new Set<string>();
  if (role === 'operator') {
    return {
      ...own,
      isAdmin: false,
      coordinatorRaceIds: none,
      organizerRaceIds: none,
      preview: info(null, null),
    };
  }
  if (role === 'admin' || !previewRaceId) return null;
  const [race] = await db
    .select({ id: races.id, name: races.name })
    .from(races)
    .where(and(eq(races.id, previewRaceId), isNull(races.archivedAt)));
  if (!race) return null;
  const only = new Set([race.id]);
  if (role === 'coordinator') {
    return {
      ...own,
      isAdmin: false,
      coordinatorRaceIds: only,
      organizerRaceIds: none,
      preview: info(race.id, race.name),
    };
  }
  // A Race Organizer has no operator profile, callsign or assignments (FR-1.8).
  return {
    ...own,
    kind: 'organizer',
    callsign: null,
    isAdmin: false,
    coordinatorRaceIds: none,
    organizerRaceIds: only,
    assignedRaceIds: [],
    preview: info(race.id, race.name),
  };
}

/** Starts, changes or (with null) ends the preview in a session. */
export async function setSessionPreview(
  db: Database,
  sessionId: string,
  preview: { role: PreviewRole; data: PreviewData; raceId: string | null } | null,
): Promise<void> {
  await db
    .update(sessions)
    .set({
      previewRole: preview?.role ?? null,
      previewData: preview?.data ?? null,
      previewRaceId: preview?.raceId ?? null,
    })
    .where(eq(sessions.id, sessionId));
}
