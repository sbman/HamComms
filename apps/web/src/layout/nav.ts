import type { SessionUser } from '@hamcomms/shared';

// Main sections (Style Guide §8), shown to everyone signed in.
export const MAIN_NAV = [
  { to: '/events', label: 'Events' },
  { to: '/calendar', label: 'Calendar' },
  { to: '/mine', label: 'Mine' },
  { to: '/profile', label: 'Profile' },
];

/** Extra main sections in the side navigation; Event Organizers don't see reports (FR-13.9). */
export function extraNav(user: SessionUser | null | undefined) {
  return user?.kind === 'operator'
    ? [
        { to: '/groups', label: 'Groups' },
        { to: '/reports', label: 'Reports' },
      ]
    : [];
}

/** Manages at least one event: owns it as Event Administrator or coordinates it (FR-1.6). */
export const managesEvents = (user: SessionUser) =>
  user.ownedEventIds.length > 0 || user.coordinatorEventIds.length > 0;

export const canSeeInvitations = (user: SessionUser) => user.isAdmin || managesEvents(user);

/** The operator directory: everyone for Administrators, their events' operators for event managers (FR-7.7). */
export const canSeeOperators = (user: SessionUser) => user.isAdmin || managesEvents(user);

/** The user guide is written for the people who run events and the system. */
export const canSeeHelp = (user: SessionUser) => user.isAdmin || user.isEventAdmin;

type NavItem = { to: string; label: string };

/**
 * Pages for running events (Event Administrators and event managers). When
 * the user is also an Administrator, the shared pages are listed under
 * Administration instead.
 */
export function manageNav(user: SessionUser | null | undefined): NavItem[] {
  if (!user) return [];
  return [
    ...(user.isEventAdmin || managesEvents(user)
      ? [{ to: '/manage', label: 'Events I manage' }]
      : []),
    ...(!user.isAdmin && canSeeInvitations(user)
      ? [{ to: '/admin/invitations', label: 'Invitations' }]
      : []),
    ...(!user.isAdmin && canSeeOperators(user)
      ? [{ to: '/admin/operators', label: 'Operators' }]
      : []),
    ...(!user.isAdmin && canSeeHelp(user) ? [{ to: '/help', label: 'Help' }] : []),
  ];
}

/** System administration pages (Administrators, FR-1.19). The API enforces the same rules. */
export function adminNav(user: SessionUser | null | undefined): NavItem[] {
  if (!user?.isAdmin) return [];
  return [
    { to: '/admin/invitations', label: 'Invitations' },
    { to: '/admin/users', label: 'Users' },
    { to: '/admin/clubs', label: 'Club applications' },
    { to: '/admin/operators', label: 'Operators' },
    { to: '/admin/event-types', label: 'Event types' },
    { to: '/admin/gear-categories', label: 'Gear categories' },
    { to: '/admin/archive', label: 'Archive' },
    { to: '/admin/audit', label: 'Audit log' },
    { to: '/admin/agreement', label: 'Agreement' },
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
