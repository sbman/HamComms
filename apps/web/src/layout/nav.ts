import type { SessionUser } from '@hamcomms/shared';

type NavItem = { to: string; label: string };

const HOME = { to: '/home', label: 'Home' };
const EVENTS = { to: '/events', label: 'Events' };
const GROUPS = { to: '/groups', label: 'Groups' };
const REPORTS = { to: '/reports', label: 'Reports' };
const PROFILE = { to: '/profile', label: 'Profile' };

/**
 * The side navigation's main sections (FR-22.10, Style Guide §8): Home first;
 * Groups and Reports for operators (Event Organizers don't see reports,
 * FR-13.9). Operators who don't run events invite people from here (FR-3.12);
 * the others have Invitations under Manage or Administration.
 */
export function mainNav(user: SessionUser | null | undefined): NavItem[] {
  if (user?.kind !== 'operator') return [HOME, EVENTS, PROFILE];
  return [
    HOME,
    EVENTS,
    GROUPS,
    REPORTS,
    PROFILE,
    ...(!user.isAdmin && !runsEvents(user)
      ? [{ to: '/admin/invitations', label: 'Invite people' }]
      : []),
  ];
}

/** The phone's bottom bar (FR-22.10): Home, Events, Groups (operators) and Profile. */
export function phoneNav(user: SessionUser | null | undefined): NavItem[] {
  return user?.kind === 'operator' ? [HOME, EVENTS, GROUPS, PROFILE] : [HOME, EVENTS, PROFILE];
}

/** Manages at least one event: owns it as Event Administrator or coordinates it (FR-1.6). */
export const managesEvents = (user: SessionUser) =>
  user.ownedEventIds.length > 0 || user.coordinatorEventIds.length > 0;

/** Has the Manage section: an Event Administrator or an event manager. */
const runsEvents = (user: SessionUser) => user.isEventAdmin || managesEvents(user);

/** FR-3.12: any Operator invites people; Event Organizers don't. */
export const canSeeInvitations = (user: SessionUser) =>
  user.isAdmin || user.kind === 'operator' || managesEvents(user);

/** The operator directory: everyone for Administrators, their events' operators for event managers (FR-7.7). */
export const canSeeOperators = (user: SessionUser) => user.isAdmin || managesEvents(user);

/** The user guide is written for the people who run events and the system. */
export const canSeeHelp = (user: SessionUser) => user.isAdmin || user.isEventAdmin;

/**
 * Pages for running events (Event Administrators and event managers); their
 * events themselves are under Events › My Events (FR-19.6). When the user is
 * also an Administrator, the shared pages are listed under Administration
 * instead.
 */
export function manageNav(user: SessionUser | null | undefined): NavItem[] {
  if (!user) return [];
  return [
    ...(!user.isAdmin && runsEvents(user)
      ? [{ to: '/admin/invitations', label: 'Invitations' }]
      : []),
    ...(!user.isAdmin && canSeeOperators(user)
      ? [{ to: '/admin/operators', label: 'Operators' }]
      : []),
    // FR-15.1, FR-15.4, FR-16.4: their own events' archive and audit entries.
    ...(!user.isAdmin && user.isEventAdmin
      ? [
          { to: '/admin/archive', label: 'Archive' },
          { to: '/admin/audit', label: 'Audit log' },
        ]
      : []),
    ...(!user.isAdmin && canSeeHelp(user) ? [{ to: '/help', label: 'Help' }] : []),
  ];
}

/** System administration pages (Administrators, FR-1.19). The API enforces the same rules. */
export function adminNav(user: SessionUser | null | undefined): NavItem[] {
  if (!user?.isAdmin) return [];
  return [
    { to: '/admin/invitations', label: 'Invitations' },
    { to: '/admin/requests', label: 'Requests to join' },
    { to: '/admin/users', label: 'Users' },
    { to: '/admin/clubs', label: 'Club applications' },
    { to: '/admin/operators', label: 'Operators' },
    { to: '/admin/event-types', label: 'Event types' },
    { to: '/admin/gear-categories', label: 'Gear categories' },
    { to: '/admin/archive', label: 'Archive' },
    { to: '/admin/retention', label: 'Retention' },
    { to: '/admin/usage', label: 'Usage' },
    { to: '/admin/member-reports', label: 'Reports from members' },
    { to: '/admin/audit', label: 'Audit log' },
    { to: '/admin/agreement', label: 'Agreement' },
    { to: '/admin/terms', label: 'Terms of use' },
    { to: '/admin/privacy', label: 'Privacy policy' },
    { to: '/admin/settings', label: 'Settings' },
    { to: '/admin/preview', label: 'Role preview' },
    // The user guide; also opened per page from the top bar's Help button.
    { to: '/help', label: 'Help' },
  ];
}

/** The side navigation's role sections, in order. */
export function roleNavSections(user: SessionUser | null | undefined) {
  return [
    { heading: 'Manage', items: manageNav(user) },
    { heading: 'Administration', items: adminNav(user) },
  ].filter((section) => section.items.length > 0);
}
