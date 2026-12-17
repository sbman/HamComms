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
  return user?.kind === 'operator' ? [{ to: '/reports', label: 'Reports' }] : [];
}

export const canSeeInvitations = (user: SessionUser) =>
  user.isAdmin || user.coordinatorEventIds.length > 0;

/** Administration pages this user may open. The API enforces the same rules. */
export function adminNav(user: SessionUser | null | undefined) {
  if (!user) return [];
  return [
    ...(canSeeInvitations(user) ? [{ to: '/admin/invitations', label: 'Invitations' }] : []),
    ...(user.isAdmin
      ? [
          { to: '/admin/users', label: 'Users' },
          { to: '/admin/operators', label: 'Operators' },
          { to: '/admin/gear-categories', label: 'Gear categories' },
          { to: '/admin/archive', label: 'Archive' },
          { to: '/admin/audit', label: 'Audit log' },
          { to: '/admin/settings', label: 'Settings' },
          { to: '/admin/preview', label: 'Role preview' },
          // The user guide (Phase 13); also opened per page from the top bar's Help button.
          { to: '/help', label: 'Help' },
        ]
      : []),
  ];
}
