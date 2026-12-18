import type { PreviewData, PreviewInfo, PreviewRole } from '@hamcomms/shared';
import { and, eq, inArray, isNull, or } from 'drizzle-orm';
import type { Database } from '../db/client.ts';
import { SAMPLE_PERSONAS, SAMPLE_EVENT } from '../db/sample-data.ts';
import {
  assignments,
  eventInvitations,
  eventRequests,
  eventRoles,
  events,
  groupMembers,
  sessions,
  users,
  type User,
} from '../db/schema/index.ts';
import type { Actor } from './permissions.ts';
import { trustedStanding, type RoleStanding } from './standing.ts';

/** An Actor without the session it came from. */
export type ActorFields = Omit<Actor, 'sessionId' | 'csrfToken'>;

/** A user's roles in effect (from `roleStanding`) and assignments, as an Actor. */
export async function actorFor(
  db: Database,
  user: User,
  standing: RoleStanding,
): Promise<ActorFields> {
  // FR-17.5, FR-17.3: their groups, and the ones they manage while their rights apply.
  const memberships = await db
    .select({ groupId: groupMembers.groupId, role: groupMembers.role })
    .from(groupMembers)
    .where(and(eq(groupMembers.userId, user.id), eq(groupMembers.status, 'active')));
  const managedGroupIds = standing.isEventAdmin
    ? memberships.filter((m) => m.role === 'manager').map((m) => m.groupId)
    : [];
  // FR-1.18, FR-17.10: events they own, and their managed groups' events (TR-5.20).
  const owned = standing.isEventAdmin
    ? await db
        .select({ id: events.id })
        .from(events)
        .where(
          managedGroupIds.length
            ? or(eq(events.ownerId, user.id), inArray(events.ownerGroupId, managedGroupIds))
            : eq(events.ownerId, user.id),
        )
    : [];
  const roles = await db
    .select({ eventId: eventRoles.eventId, role: eventRoles.role })
    .from(eventRoles)
    .where(eq(eventRoles.userId, user.id));
  const assigned = await db
    .selectDistinct({ eventId: assignments.eventId })
    .from(assignments)
    .where(eq(assignments.userId, user.id));
  // FR-4.21, FR-4.22: invitations and requests also show an event to them.
  const requested = await db
    .select({ eventId: eventRequests.eventId })
    .from(eventRequests)
    .where(eq(eventRequests.userId, user.id));
  const invited = await db
    .select({ eventId: eventInvitations.eventId })
    .from(eventInvitations)
    .where(
      and(
        eq(eventInvitations.userId, user.id),
        isNull(eventInvitations.declinedAt),
        isNull(eventInvitations.withdrawnAt),
      ),
    );
  return {
    userId: user.id,
    email: user.email,
    fullName: user.fullName,
    callsign: user.callsign,
    kind: user.kind,
    isAdmin: standing.isAdmin,
    isEventAdmin: standing.isEventAdmin,
    contactSharing: user.contactSharing,
    themePreference: user.themePreference,
    ownedEventIds: new Set(owned.map((e) => e.id)),
    coordinatorEventIds: new Set(
      roles.filter((r) => r.role === 'coordinator').map((r) => r.eventId),
    ),
    organizerEventIds: new Set(roles.filter((r) => r.role === 'organizer').map((r) => r.eventId)),
    assignedEventIds: assigned.map((a) => a.eventId),
    requestedEventIds: requested.map((r) => r.eventId),
    invitedEventIds: invited.map((i) => i.eventId),
    groupIds: memberships.map((m) => m.groupId),
    managedGroupIds,
    ...(standing.mfaSetupNeeded ? { mfaSetupNeeded: true } : {}),
    ...(standing.agreementNeeded ? { agreementNeeded: true } : {}),
  };
}

interface PreviewSession {
  previewRole: PreviewRole;
  previewData: PreviewData;
  previewEventId: string | null;
}

/**
 * The Actor an Administrator's role preview acts as (FR-1.13), or null if
 * the preview can't continue (its event is gone or archived, or there is no
 * sample data).
 *
 * - Live data: the Administrator themselves, with only the previewed role's
 *   rights (never more than they already have: an Event Administrator
 *   preview runs only the events the Administrator owns, if any).
 * - Sample data: one of the made-up people in the sample schema; every query
 *   in the request then runs against that schema (see `switchableDb`).
 */
export async function previewActor(
  db: Database,
  sampleDb: Database | undefined,
  admin: User,
  standing: RoleStanding,
  { previewRole: role, previewData: data, previewEventId }: PreviewSession,
): Promise<ActorFields | null> {
  const administrator = { fullName: admin.fullName, callsign: admin.callsign };
  const info = (eventId: string | null, eventName: string | null): PreviewInfo => ({
    role,
    data,
    eventId,
    eventName,
    administrator,
  });

  if (data === 'sample') {
    if (!sampleDb) return null;
    const [person] = await sampleDb
      .select()
      .from(users)
      .where(eq(users.email, SAMPLE_PERSONAS[role]));
    if (!person) return null;
    const actor = await actorFor(sampleDb, person, trustedStanding(person));
    let event: { id: string; name: string } | undefined;
    if (role === 'coordinator' || role === 'organizer') {
      [event] = await sampleDb
        .select({ id: events.id, name: events.name })
        .from(events)
        .where(eq(events.name, SAMPLE_EVENT));
    }
    // Keep the Administrator's own theme rather than switching to the sample person's.
    return {
      ...actor,
      themePreference: admin.themePreference,
      preview: info(event?.id ?? null, event?.name ?? null),
    };
  }

  const own = await actorFor(db, admin, standing);
  const none = new Set<string>();
  const operator = {
    ...own,
    isAdmin: false,
    isEventAdmin: false,
    managedGroupIds: [],
    ownedEventIds: none,
    coordinatorEventIds: none,
    organizerEventIds: none,
  };
  if (role === 'operator') return { ...operator, preview: info(null, null) };
  if (role === 'eventadmin') {
    return {
      ...operator,
      isEventAdmin: true,
      managedGroupIds: own.managedGroupIds ?? [],
      ownedEventIds: own.ownedEventIds,
      preview: info(null, null),
    };
  }
  if (role === 'admin' || !previewEventId) return null;
  const [event] = await db
    .select({ id: events.id, name: events.name })
    .from(events)
    .where(and(eq(events.id, previewEventId), isNull(events.archivedAt)));
  if (!event) return null;
  const only = new Set([event.id]);
  if (role === 'coordinator') {
    return { ...operator, coordinatorEventIds: only, preview: info(event.id, event.name) };
  }
  // An Event Organizer has no operator profile, callsign or assignments (FR-1.8).
  return {
    ...operator,
    kind: 'organizer',
    callsign: null,
    organizerEventIds: only,
    assignedEventIds: [],
    requestedEventIds: [],
    invitedEventIds: [],
    preview: info(event.id, event.name),
  };
}

/** Starts, changes or (with null) ends the preview in a session. */
export async function setSessionPreview(
  db: Database,
  sessionId: string,
  preview: { role: PreviewRole; data: PreviewData; eventId: string | null } | null,
): Promise<void> {
  await db
    .update(sessions)
    .set({
      previewRole: preview?.role ?? null,
      previewData: preview?.data ?? null,
      previewEventId: preview?.eventId ?? null,
    })
    .where(eq(sessions.id, sessionId));
}
