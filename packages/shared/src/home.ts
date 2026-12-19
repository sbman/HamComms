import type { EventStatus } from './events.ts';
import type { GroupKind } from './groups.ts';

/** A list on Home: every item, and how many (Home shows the first few, FR-22.8). */
export interface HomeList<T> {
  items: T[];
  total: number;
}

/** FR-22.2: an event invitation sent to the member, not yet answered. */
export interface HomeEventInvitation {
  invitationId: string;
  eventId: string;
  eventName: string;
  startDate: string;
  endDate: string;
  invitedBy: string | null;
}

/** FR-22.2: a group invitation sent to the member, not yet answered. */
export interface HomeGroupInvitation {
  groupId: string;
  groupName: string;
  verifiedClub: boolean;
  invitedBy: string | null;
}

/** FR-22.4: an upcoming event the member manages, or is linked to as Event Organizer. */
export interface HomeManagedEvent {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  status: EventStatus;
  /** Operators still needed, counted over time (FR-19.2). */
  openPositions: number;
  /** owner, coordinator or organizer. */
  roles: string[];
}

/** FR-22.6: an open invitation the member sent. */
export interface HomeSentInvitation {
  kind: 'join' | 'event' | 'group';
  id: string;
  /** A member by name and callsign, or a new person by the address typed. */
  to: string;
  /** What it is for: HamComms, an event's name or a group's name. */
  for: string;
  sentAt: string;
  /** When a join invitation's link stops working. */
  expiresAt: string | null;
  /** Where it can be resent or withdrawn. */
  link: string;
}

/** FR-22.7: a group the member belongs to. */
export interface HomeGroup {
  id: string;
  name: string;
  kind: GroupKind;
  role: 'member' | 'manager';
  /** For Group Managers: requests to join waiting; null for other members. */
  waitingRequests: number | null;
}

export interface HomeData {
  invitationsReceived: { events: HomeEventInvitation[]; groups: HomeGroupInvitation[] };
  eventsManaged: HomeList<HomeManagedEvent>;
  invitationsSent: HomeList<HomeSentInvitation>;
  groups: HomeList<HomeGroup>;
}

/** FR-22.8: how many items each list on Home shows. */
export const HOME_LIST_LENGTH = 5;
