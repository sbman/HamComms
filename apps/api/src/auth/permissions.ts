import type { InvitationRole, PreviewInfo, SessionUser } from '@raceorg/shared';

/** The signed-in user making a request, with their roles. */
export interface Actor {
  userId: string;
  sessionId: string;
  csrfToken: string;
  email: string;
  fullName: string;
  callsign: string | null;
  kind: 'operator' | 'organizer';
  isAdmin: boolean;
  contactSharing: boolean;
  themePreference: 'system' | 'dark' | 'light';
  coordinatorRaceIds: ReadonlySet<string>;
  organizerRaceIds: ReadonlySet<string>;
  /** Races the viewer is assigned to work. */
  assignedRaceIds?: readonly string[];
  /** Set while an Administrator previews a role (FR-1.13); the rest describes the previewed role. */
  preview?: PreviewInfo;
  /** FR-2.9: an Administrator acting as an Operator until they set up two-step sign-in. */
  mfaSetupNeeded?: boolean;
}

/**
 * The central authorization module (TR-5.9). Every permission decision goes
 * through these functions, so the rules live in one place and are covered by
 * the permission-matrix tests (TR-5.12).
 */
export const can = {
  /**
   * FR-1.13: preview the app as another role. Only Administrators; during a
   * preview (which only an Administrator can be in) they may switch or end it.
   */
  previewRoles: (actor: Actor) => actor.isAdmin || actor.preview !== undefined,

  /** FR-1.3, FR-2.4: manage accounts and roles. */
  manageUsers: (actor: Actor) => actor.isAdmin,

  /** FR-3.6, FR-3.10: see invitations (Administrators: all; Coordinators: their own). */
  viewInvitations: (actor: Actor) => actor.isAdmin || actor.coordinatorRaceIds.size > 0,

  /**
   * FR-3.1, FR-3.10: Administrators invite any role. Race Coordinators invite
   * only Race Organizers, and only for races they coordinate.
   */
  invite: (actor: Actor, role: InvitationRole, raceIds: readonly string[]) =>
    actor.isAdmin ||
    (role === 'organizer' &&
      raceIds.length > 0 &&
      raceIds.every((raceId) => actor.coordinatorRaceIds.has(raceId))),

  /** FR-3.6, FR-3.10: resend or revoke an invitation. */
  manageInvitation: (actor: Actor, invitation: { invitedBy: string | null }) =>
    actor.isAdmin || invitation.invitedBy === actor.userId,

  /** FR-4.9: Operators see every race; Race Organizers see only their linked races. */
  viewRace: (actor: Actor, raceId: string) =>
    actor.kind === 'operator' || actor.organizerRaceIds.has(raceId),

  /** FR-1.6, FR-4.2: race managers are Administrators and that race's Coordinators. */
  manageRace: (actor: Actor, raceId: string) =>
    actor.isAdmin || actor.coordinatorRaceIds.has(raceId),

  /**
   * FR-4.1, FR-4.10, FR-1.5, FR-1.7: create, cancel, copy and delete races, and
   * appoint Race Coordinators. Coordinators can't.
   */
  administerRaces: (actor: Actor) => actor.isAdmin,

  /** FR-1.8, FR-3.11: link Race Organizer accounts to a race. */
  linkOrganizers: (actor: Actor, raceId: string) =>
    actor.isAdmin || actor.coordinatorRaceIds.has(raceId),

  /** FR-10, FR-1.8: operators (including Coordinators and Administrators) request to work races. */
  requestToWork: (actor: Actor) => actor.kind === 'operator',

  /** Race Organizers can view staffing (read-only); race managers manage it (FR-11). */
  viewStaffing: (actor: Actor, raceId: string) =>
    can.manageRace(actor, raceId) || actor.organizerRaceIds.has(raceId),

  /** FR-10.3: the race team is visible to its assigned operators, race managers and organizers. */
  viewTeam: (actor: Actor, raceId: string) =>
    can.viewStaffing(actor, raceId) || (actor.assignedRaceIds ?? []).includes(raceId),

  /** FR-13.5, FR-13.9: every operator reads after-action reports; Race Organizers don't. */
  readReports: (actor: Actor) => actor.kind === 'operator',

  /** FR-13.7: race managers write a race-level report. */
  writeRaceReport: (actor: Actor, raceId: string) => can.manageRace(actor, raceId),

  /** FR-14.4: race managers mark who worked a race. */
  markAttendance: (actor: Actor, raceId: string) => can.manageRace(actor, raceId),

  /** FR-14.2, FR-14.3: your own history; Administrators see anyone's. */
  viewHistory: (actor: Actor, userId: string) => actor.userId === userId || actor.isAdmin,

  /** FR-14.4: Administrators add past races worked before RaceOrg. */
  addHistory: (actor: Actor) => actor.isAdmin,

  /** FR-7.6, FR-8.5: see and edit anyone's profile and gear. */
  manageProfiles: (actor: Actor) => actor.isAdmin,

  /**
   * How much of someone's contact information the viewer may see (FR-7.7,
   * FR-7.10, FR-10.3, FR-12.2, FR-1.11, TR-5.11). The caller supplies the race
   * relationships; screens from Phase 6 on look them up.
   */
  seeContact: (viewer: Actor, subject: ContactSubject): ContactAccess => {
    if (viewer.userId === subject.id || viewer.isAdmin) return 'full';
    const shares = (ids: readonly string[], set: ReadonlySet<string>) =>
      ids.some((id) => set.has(id));
    // FR-7.7: Coordinators see everyone who requested or was assigned to their races.
    if (shares(subject.workingRaceIds, viewer.coordinatorRaceIds)) return 'full';
    // FR-1.11: Organizers always see their race's Coordinators.
    if (shares(subject.coordinatorRaceIds, viewer.organizerRaceIds)) return 'full';
    if (!subject.contactSharing) return 'none';
    // FR-12.2: Organizers see assigned operators who opted in.
    if (shares(subject.assignedRaceIds, viewer.organizerRaceIds)) return 'shared';
    // FR-10.3: operators on the same race team see each other if they opted in.
    if (
      viewer.kind === 'operator' &&
      shares(subject.assignedRaceIds, new Set(viewer.assignedRaceIds ?? []))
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
  contactSharing: boolean;
  /** Races they requested to work or are assigned to (Phase 6–7). */
  workingRaceIds: readonly string[];
  /** Races they are assigned to (Phase 7). */
  assignedRaceIds: readonly string[];
  /** Races they coordinate. */
  coordinatorRaceIds: readonly string[];
}

export function toSessionUser(actor: Actor): SessionUser {
  return {
    id: actor.userId,
    email: actor.email,
    fullName: actor.fullName,
    callsign: actor.callsign,
    kind: actor.kind,
    isAdmin: actor.isAdmin,
    coordinatorRaceIds: [...actor.coordinatorRaceIds],
    organizerRaceIds: [...actor.organizerRaceIds],
    contactSharing: actor.contactSharing,
    themePreference: actor.themePreference,
    ...(actor.preview ? { preview: actor.preview } : {}),
    ...(actor.mfaSetupNeeded ? { mfaSetupNeeded: true } : {}),
  };
}
