import type { InvitationRole, PreviewInfo, SessionUser } from '@hamcomms/shared';
import { and, eq, inArray, isNull, ne, or, sql, type SQL } from 'drizzle-orm';
import { events } from '../db/schema/index.ts';

/** The signed-in user making a request, with their roles. */
export interface Actor {
  userId: string;
  sessionId: string;
  csrfToken: string;
  email: string;
  fullName: string;
  callsign: string | null;
  kind: 'operator' | 'organizer';
  /** Administrator rights in effect: the role, with two-step sign-in (TR-5.20). */
  isAdmin: boolean;
  /** Event Administrator rights in effect: the role, two-step sign-in and the current agreement (TR-5.20). */
  isEventAdmin: boolean;
  contactSharing: boolean;
  themePreference: 'system' | 'dark' | 'light';
  /** Events the actor owns as their Event Administrator; empty while the rights lapse (FR-1.18). */
  ownedEventIds: ReadonlySet<string>;
  coordinatorEventIds: ReadonlySet<string>;
  organizerEventIds: ReadonlySet<string>;
  /** Events the viewer is assigned to work. */
  assignedEventIds?: readonly string[];
  /** Events the viewer asked to work (FR-4.22: they keep seeing them if visibility narrows). */
  requestedEventIds?: readonly string[];
  /** Events the viewer has an open invitation to (FR-4.20, FR-4.21). */
  invitedEventIds?: readonly string[];
  /** Groups the viewer is an active member of (FR-17.5). */
  groupIds?: readonly string[];
  /** Groups the viewer manages; only while their Event Administrator rights apply (FR-17.3). */
  managedGroupIds?: readonly string[];
  /** Set while an Administrator previews a role (FR-1.13); the rest describes the previewed role. */
  preview?: PreviewInfo;
  /** FR-1.16: holds a role that needs two-step sign-in, and hasn't set it up. */
  mfaSetupNeeded?: boolean;
  /** FR-1.15: an Event Administrator who hasn't accepted the current agreement. */
  agreementNeeded?: boolean;
  /** FR-21.2: must accept a changed version of the terms of use. */
  termsNeeded?: boolean;
}

/** The facts about an event that decide who may see it (FR-4.3, FR-4.9, FR-4.17, FR-4.18). */
export interface EventVisibility {
  id: string;
  suspendedAt: Date | null;
  status: string;
  visibility: string;
  visibleGroupId?: string | null;
}

/** Events the viewer is involved in: invited, requested or assigned (FR-4.21, FR-4.22). */
export const involvedEventIds = (actor: Actor): string[] => [
  ...new Set([
    ...(actor.invitedEventIds ?? []),
    ...(actor.requestedEventIds ?? []),
    ...(actor.assignedEventIds ?? []),
  ]),
];

/** Event managers (FR-1.6): the event's Event Administrator and its Event Coordinators. */
const manages = (actor: Actor, eventId: string) =>
  actor.ownedEventIds.has(eventId) || actor.coordinatorEventIds.has(eventId);

/** Every event the actor manages. */
export const managedEventIds = (actor: Actor): ReadonlySet<string> =>
  new Set([...actor.ownedEventIds, ...actor.coordinatorEventIds]);

/**
 * The central authorization module (TR-5.9). Every permission decision goes
 * through these functions, so the rules live in one place and are covered by
 * the permission-matrix tests (TR-5.12).
 *
 * Event Administrators run only the events they own (FR-1.18); Event
 * Coordinators manage the events they coordinate (FR-1.6). Administrators run
 * the system and can see, suspend and transfer any event, but don't edit an
 * event unless they are also one of its managers (FR-1.19).
 */
export const can = {
  /**
   * FR-1.13: preview the app as another role. Only Administrators; during a
   * preview (which only an Administrator can be in) they may switch or end it.
   */
  previewRoles: (actor: Actor) => actor.isAdmin || actor.preview !== undefined,

  /** FR-1.3, FR-1.19, FR-2.4: manage accounts and roles. */
  manageUsers: (actor: Actor) => actor.isAdmin,

  /**
   * FR-3.6, FR-3.10, FR-3.12: see invitations: Administrators all of them;
   * every operator (members invite people too) the ones they sent.
   */
  viewInvitations: (actor: Actor) => actor.isAdmin || actor.kind === 'operator',

  /**
   * FR-3.1, FR-3.2, FR-3.10, FR-3.12: Administrators invite Administrators;
   * any operator invites Operators (within the limits checked by the route).
   * Event Organizers are invited by event managers, linked only to events they
   * manage (Administrators included: they don't manage other people's events,
   * FR-1.19).
   */
  invite: (actor: Actor, role: InvitationRole, eventIds: readonly string[]) =>
    role === 'organizer'
      ? eventIds.length > 0 && eventIds.every((eventId) => manages(actor, eventId))
      : role === 'operator'
        ? actor.isAdmin || actor.kind === 'operator'
        : actor.isAdmin,

  /** FR-3.6, FR-3.10: resend or revoke an invitation. */
  manageInvitation: (actor: Actor, invitation: { invitedBy: string | null }) =>
    actor.isAdmin || invitation.invitedBy === actor.userId,

  /** FR-1.14, FR-4.1: Event Administrators create events, which they then own. */
  createEvents: (actor: Actor) => actor.isEventAdmin,

  /**
   * Who sees an event (TR-5.21). Its managers and Administrators always do
   * (FR-1.19). Otherwise not while it is suspended (FR-4.17) or a Draft
   * (FR-4.3). Event Organizers see only their linked events (FR-4.9).
   * Operators see Public events, and any event they are invited to, asked to
   * work or are assigned to (FR-4.18, FR-4.21, FR-4.22). `visibleEventsWhere`
   * is the same rule as a database filter; keep them in step.
   */
  viewEvent: (actor: Actor, event: EventVisibility) => {
    if (actor.isAdmin || manages(actor, event.id)) return true;
    if (event.suspendedAt || event.status === 'draft') return false;
    if (actor.kind === 'organizer') return actor.organizerEventIds.has(event.id);
    if (event.visibility === 'public' || involvedEventIds(actor).includes(event.id)) return true;
    // FR-4.19, FR-17.11: a Group event is seen by that group's members.
    return (
      event.visibility === 'group' &&
      !!event.visibleGroupId &&
      (actor.groupIds ?? []).includes(event.visibleGroupId)
    );
  },

  /** FR-1.6, FR-4.2: event managers edit the event, its stations, staffing and documents. */
  manageEvent: (actor: Actor, eventId: string) => manages(actor, eventId),

  /**
   * FR-1.18, FR-1.7: the event's own Event Administrator cancels, copies,
   * deletes, archives and unarchives it, and appoints its Event Coordinators.
   */
  administerEvent: (actor: Actor, eventId: string) => actor.ownedEventIds.has(eventId),

  /** FR-4.16: offer an event to another Event Administrator. */
  transferEvent: (actor: Actor, eventId: string) =>
    actor.isAdmin || actor.ownedEventIds.has(eventId),

  /** FR-4.17, FR-15.4: suspend events, and see archived and suspended ones. */
  superviseEvents: (actor: Actor) => actor.isAdmin,

  /** FR-1.8, FR-3.11: link Event Organizer accounts to an event. */
  linkOrganizers: (actor: Actor, eventId: string) => manages(actor, eventId),

  /** FR-10, FR-1.8: operators (including Event Administrators and Administrators) request to work events. */
  requestToWork: (actor: Actor) => actor.kind === 'operator',

  /**
   * Staffing (FR-11): event managers manage it; Event Organizers and
   * Administrators see it read-only (FR-1.9, FR-1.19).
   */
  viewStaffing: (actor: Actor, eventId: string) =>
    manages(actor, eventId) || actor.organizerEventIds.has(eventId) || actor.isAdmin,

  /** FR-10.3: the event team is visible to its assigned operators, event managers and organizers. */
  viewTeam: (actor: Actor, eventId: string) =>
    can.viewStaffing(actor, eventId) || (actor.assignedEventIds ?? []).includes(eventId),

  /**
   * FR-13.9: operators have the Reports pages; Event Organizers don't. Which
   * reports they read is `readableReportsWhere` (FR-13.5).
   */
  readReports: (actor: Actor) => actor.kind === 'operator',

  /** FR-17.2: Event Administrators (and Administrators, FR-1.20) start groups. */
  createGroups: (actor: Actor) => actor.isEventAdmin,

  /** FR-17.3: a group's Group Managers manage it, while their Event Administrator rights apply. */
  manageGroup: (actor: Actor, groupId: string) => (actor.managedGroupIds ?? []).includes(groupId),

  /** FR-17.13, FR-17.17: Administrators edit, suspend and delete any group, and verify clubs. */
  superviseGroups: (actor: Actor) => actor.isAdmin,

  /** FR-17.9: a group's members (and Administrators) see who else belongs. */
  viewGroupMembers: (actor: Actor, groupId: string) =>
    actor.isAdmin || (actor.groupIds ?? []).includes(groupId),

  /** FR-11.8: a group's Group Managers, and Administrators, keep its helpers. */
  manageHelpers: (actor: Actor, groupId: string) =>
    actor.isAdmin || (actor.managedGroupIds ?? []).includes(groupId),

  /** FR-11.9: a group's members, and Administrators, see its helpers. */
  viewHelpers: (actor: Actor, groupId: string) =>
    actor.isAdmin || (actor.groupIds ?? []).includes(groupId),

  /** FR-13.7: event managers write an event-level report. */
  writeEventReport: (actor: Actor, eventId: string) => manages(actor, eventId),

  /** FR-14.4: event managers mark who worked an event. */
  markAttendance: (actor: Actor, eventId: string) => manages(actor, eventId),

  /** FR-14.2, FR-14.3: your own history; Administrators see anyone's. */
  viewHistory: (actor: Actor, userId: string) => actor.userId === userId || actor.isAdmin,

  /** FR-14.4: Administrators add past events worked before HamComms. */
  addHistory: (actor: Actor) => actor.isAdmin,

  /** FR-7.6, FR-8.5: see and edit anyone's profile and gear. */
  manageProfiles: (actor: Actor) => actor.isAdmin,

  /**
   * FR-7.7, FR-8.5: the operator directory. Administrators see everyone;
   * event managers see the operators involved in the events they manage.
   */
  viewOperators: (actor: Actor) => actor.isAdmin || managedEventIds(actor).size > 0,

  /**
   * How much of someone's contact information the viewer may see (FR-7.6,
   * FR-7.7, FR-7.10, FR-10.3, FR-12.2, FR-1.11, TR-5.11). The caller supplies
   * the event relationships.
   */
  seeContact: (viewer: Actor, subject: ContactSubject): ContactAccess => {
    if (viewer.userId === subject.id || viewer.isAdmin) return 'full';
    const shares = (ids: readonly string[], set: ReadonlySet<string>) =>
      ids.some((id) => set.has(id));
    // FR-7.7: event managers see everyone who requested or was assigned to their events.
    if (shares(subject.workingEventIds, managedEventIds(viewer))) return 'full';
    // FR-1.11: Organizers always see their event's managers.
    if (shares(subject.managedEventIds, viewer.organizerEventIds)) return 'full';
    // FR-7.8 (b), FR-17.9: members of the same group see those who share with their groups.
    if (
      subject.groupContactSharing &&
      viewer.kind === 'operator' &&
      shares(subject.groupIds ?? [], new Set(viewer.groupIds ?? []))
    )
      return 'shared';
    if (!subject.contactSharing) return 'none';
    // FR-12.2: Organizers see assigned operators who opted in.
    if (shares(subject.assignedEventIds, viewer.organizerEventIds)) return 'shared';
    // FR-10.3: operators on the same event team see each other if they opted in.
    if (
      viewer.kind === 'operator' &&
      shares(subject.assignedEventIds, new Set(viewer.assignedEventIds ?? []))
    ) {
      return 'shared';
    }
    return 'none';
  },
};

/** 'full': every contact field. 'shared': phone and email only. 'none': neither. */
export type ContactAccess = 'full' | 'shared' | 'none';

/** The facts about a person needed to decide who may see their contact details. */
export interface ContactSubject {
  id: string;
  /** FR-7.8 (a): shares with their event teams and those events' Organizers. */
  contactSharing: boolean;
  /** FR-7.8 (b): shares with the members of their groups. */
  groupContactSharing?: boolean;
  /** Groups they are an active member of. */
  groupIds?: readonly string[];
  /** Events they requested to work or are assigned to (Phase 6–7). */
  workingEventIds: readonly string[];
  /** Events they are assigned to (Phase 7). */
  assignedEventIds: readonly string[];
  /** Events they manage: own as Event Administrator or coordinate. */
  managedEventIds: readonly string[];
}

export function toSessionUser(actor: Omit<Actor, 'sessionId' | 'csrfToken'>): SessionUser {
  return {
    id: actor.userId,
    email: actor.email,
    fullName: actor.fullName,
    callsign: actor.callsign,
    kind: actor.kind,
    isAdmin: actor.isAdmin,
    isEventAdmin: actor.isEventAdmin,
    ownedEventIds: [...actor.ownedEventIds],
    coordinatorEventIds: [...actor.coordinatorEventIds],
    organizerEventIds: [...actor.organizerEventIds],
    contactSharing: actor.contactSharing,
    themePreference: actor.themePreference,
    ...(actor.preview ? { preview: actor.preview } : {}),
    ...(actor.mfaSetupNeeded ? { mfaSetupNeeded: true } : {}),
    ...(actor.agreementNeeded ? { agreementNeeded: true } : {}),
    ...(actor.termsNeeded ? { termsNeeded: true } : {}),
  };
}

/**
 * `can.viewEvent` as a filter on the `events` table, for every list, search,
 * calendar and count (TR-5.21), so none returns or counts an event the viewer
 * can't see. Undefined means no limit (Administrators).
 */
export function visibleEventsWhere(actor: Actor): SQL | undefined {
  const groupIds = [...(actor.groupIds ?? [])];
  if (actor.isAdmin) return undefined;
  const managed = [...managedEventIds(actor)];
  const open = and(isNull(events.suspendedAt), ne(events.status, 'draft'));
  let seen: SQL | undefined;
  if (actor.kind === 'organizer') {
    const linked = [...actor.organizerEventIds];
    seen = linked.length ? and(open, inArray(events.id, linked)) : undefined;
  } else {
    const involved = involvedEventIds(actor);
    seen = and(
      open,
      or(
        eq(events.visibility, 'public'),
        involved.length ? inArray(events.id, involved) : undefined,
        groupIds.length
          ? and(eq(events.visibility, 'group'), inArray(events.visibleGroupId, groupIds))
          : undefined,
      ),
    );
  }
  const parts = [seen, managed.length ? inArray(events.id, managed) : undefined].filter(
    (p): p is SQL => p !== undefined,
  );
  return parts.length === 0 ? sql`false` : parts.length === 1 ? parts[0] : or(...parts);
}

/**
 * FR-13.5: the after-action reports a reader may see, as a filter on
 * `reports` joined to `events`: those of events they manage, were assigned to,
 * or whose owning group they belong to, and those the event shared with all
 * members. Administrators read every report.
 */
export function readableReportsWhere(actor: Actor): SQL | undefined {
  if (actor.isAdmin) return undefined;
  const managed = [...managedEventIds(actor)];
  const assigned = [...(actor.assignedEventIds ?? [])];
  const groupIds = [...(actor.groupIds ?? [])];
  return or(
    eq(events.reportsShared, true),
    managed.length ? inArray(events.id, managed) : undefined,
    assigned.length ? inArray(events.id, assigned) : undefined,
    groupIds.length ? inArray(events.ownerGroupId, groupIds) : undefined,
  );
}
