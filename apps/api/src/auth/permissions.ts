import type { InvitationRole, SessionUser } from '@raceorg/shared';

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
  coordinatorRaceIds: ReadonlySet<string>;
  organizerRaceIds: ReadonlySet<string>;
}

/**
 * The central authorization module (TR-5.9). Every permission decision goes
 * through these functions, so the rules live in one place and are covered by
 * the permission-matrix tests (TR-5.12).
 */
export const can = {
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
};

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
  };
}
