/**
 * The user guide's section for each page, for the context-sensitive Help
 * button. Ids match `GUIDE_SECTIONS` in guide-content.tsx; a test checks that
 * every id here exists there.
 */
const EVENT_PAGES: Record<string, string> = {
  '': 'events',
  stations: 'stations',
  frequencies: 'frequencies',
  documentation: 'documentation',
  guidelines: 'documentation',
  request: 'requests',
  requests: 'requests',
  invitations: 'event-invitations',
  coverage: 'coverage',
  team: 'team',
  schedule: 'schedule',
  reports: 'reports',
};

const PAGES: [RegExp, string][] = [
  [/^\/home\/history/, 'history'],
  [/^\/home\/invite/, 'invitations'],
  [/^\/home/, 'home'],
  [/^\/reports/, 'reports'],
  [/^\/events\/new/, 'events'],
  [/^\/events\/?$/, 'events'],
  [/^\/profile\/event-admin/, 'event-admins'],
  [/^\/profile/, 'profile'],
  [/^\/manage$/, 'getting-started'],
  [/^\/admin$/, 'getting-started'],
  [/^\/groups/, 'groups'],
  [/^\/admin\/clubs/, 'clubs'],
  [/^\/admin\/invitations/, 'invitations'],
  [/^\/admin\/requests/, 'requests-to-join'],
  [/^\/admin\/import/, 'import-people'],
  [/^\/vouch/, 'requests-to-join'],
  [/^\/report$/, 'profile'],
  [/^\/accept-terms/, 'agreement'],
  [/^\/admin\/users/, 'users'],
  [/^\/admin\/operators/, 'operators'],
  [/^\/admin\/event-types/, 'event-types'],
  [/^\/admin\/gear-categories/, 'gear-categories'],
  [/^\/admin\/archive/, 'archive'],
  [/^\/admin\/audit/, 'audit-log'],
  [/^\/admin\/agreement/, 'agreement'],
  [/^\/admin\/terms/, 'agreement'],
  [/^\/admin\/privacy/, 'agreement'],
  [/^\/admin\/retention/, 'retention'],
  [/^\/admin\/usage/, 'usage'],
  [/^\/admin\/member-reports/, 'member-reports'],
  [/^\/admin\/settings/, 'settings'],
  [/^\/admin\/preview/, 'role-preview'],
];

export function helpSectionFor(pathname: string): string {
  // An event's own pages: /events/<id>/<page>/...
  const event = /^\/events\/[^/]+(?:\/([^/]+))?/.exec(pathname);
  if (event && event[0] !== '/events/new') {
    const section = EVENT_PAGES[event[1] ?? ''];
    if (section) return section;
  }
  return PAGES.find(([pattern]) => pattern.test(pathname))?.[1] ?? 'getting-started';
}

/** Every section a page can open, for the test that keeps this list and the guide in step. */
export const HELP_TARGETS = [
  'getting-started',
  ...new Set([...Object.values(EVENT_PAGES), ...PAGES.map(([, id]) => id)]),
];
