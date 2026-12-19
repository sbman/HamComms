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

/**
 * The phone's bottom bar (FR-22.10): Home, Events, and for operators Groups and
 * Reports. Profile is in the top bar's profile menu.
 */
export function phoneNav(user: SessionUser | null | undefined): NavItem[] {
  return user?.kind === 'operator' ? [HOME, EVENTS, GROUPS, REPORTS] : [HOME, EVENTS];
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

export type NavSection = { heading: string; items: NavItem[] };

/** Keeps the sections that have something in them. */
const nonEmpty = (sections: NavSection[]) => sections.filter((s) => s.items.length > 0);

/**
 * The Manage page's keys (FR-22.11): pages for running events, for Event
 * Administrators and event managers; their events themselves are under Events
 * › My Events (FR-19.6). An Administrator finds the shared pages under
 * Administration instead.
 */
export function manageSections(user: SessionUser | null | undefined): NavSection[] {
  if (!user || user.isAdmin) return [];
  return nonEmpty([
    {
      heading: 'People',
      items: [
        ...(runsEvents(user) ? [{ to: '/admin/invitations', label: 'Invitations' }] : []),
        ...(canSeeOperators(user) ? [{ to: '/admin/operators', label: 'Operators' }] : []),
      ],
    },
    // FR-15.1, FR-15.4, FR-16.4: their own events' archive and audit entries.
    {
      heading: 'Records',
      items: user.isEventAdmin
        ? [
            { to: '/admin/archive', label: 'Archive' },
            { to: '/admin/audit', label: 'Audit log' },
          ]
        : [],
    },
    { heading: 'Help', items: canSeeHelp(user) ? [{ to: '/help', label: 'User guide' }] : [] },
  ]);
}

/** The Administration page's keys (Administrators, FR-1.19, FR-22.11). The API enforces the same rules. */
export function adminSections(user: SessionUser | null | undefined): NavSection[] {
  if (!user?.isAdmin) return [];
  return [
    {
      heading: 'People',
      items: [
        { to: '/admin/invitations', label: 'Invitations' },
        { to: '/admin/requests', label: 'Requests to join' },
        { to: '/admin/import', label: 'Import people' },
        { to: '/admin/users', label: 'Users' },
        { to: '/admin/operators', label: 'Operators' },
        { to: '/admin/member-reports', label: 'Reports from members' },
      ],
    },
    {
      heading: 'Events and groups',
      items: [
        { to: '/admin/clubs', label: 'Club applications' },
        { to: '/admin/event-types', label: 'Event types' },
        { to: '/admin/gear-categories', label: 'Gear categories' },
        { to: '/admin/archive', label: 'Archive' },
        { to: '/admin/retention', label: 'Retention' },
      ],
    },
    {
      heading: 'Policies',
      items: [
        { to: '/admin/agreement', label: 'Agreement' },
        { to: '/admin/terms', label: 'Terms of use' },
        { to: '/admin/privacy', label: 'Privacy policy' },
      ],
    },
    {
      heading: 'System',
      items: [
        { to: '/admin/usage', label: 'Usage' },
        { to: '/admin/audit', label: 'Audit log' },
        { to: '/admin/settings', label: 'Settings' },
        { to: '/admin/preview', label: 'Role preview' },
        { to: '/help', label: 'User guide' },
      ],
    },
  ];
}

/**
 * FR-22.11: the Manage or Administration page a section page belongs to, for
 * its link back; null for any other page. Administrators' shared pages belong
 * to Administration.
 */
export function sectionHomeFor(
  user: SessionUser | null | undefined,
  pathname: string,
): NavItem | null {
  const listed = (sections: NavSection[]) =>
    sections.some((s) => s.items.some((item) => item.to === pathname));
  if (listed(adminSections(user))) return { to: '/admin', label: 'Administration' };
  if (listed(manageSections(user))) return { to: '/manage', label: 'Manage' };
  return null;
}
