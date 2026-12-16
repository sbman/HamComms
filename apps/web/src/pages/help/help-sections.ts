/**
 * The user guide's section for each page, for the context-sensitive Help
 * button. Ids match `GUIDE_SECTIONS` in guide-content.tsx; a test checks that
 * every id here exists there.
 */
const RACE_PAGES: Record<string, string> = {
  '': 'races',
  stations: 'stations',
  frequencies: 'frequencies',
  documentation: 'documentation',
  guidelines: 'documentation',
  request: 'requests',
  requests: 'requests',
  coverage: 'coverage',
  team: 'team',
  schedule: 'schedule',
  reports: 'reports',
};

const PAGES: [RegExp, string][] = [
  [/^\/mine\/history/, 'history'],
  [/^\/mine/, 'mine'],
  [/^\/reports/, 'reports'],
  [/^\/races\/new/, 'races'],
  [/^\/calendar/, 'races'],
  [/^\/races\/?$/, 'races'],
  [/^\/profile/, 'profile'],
  [/^\/admin\/invitations/, 'invitations'],
  [/^\/admin\/users/, 'users'],
  [/^\/admin\/operators/, 'operators'],
  [/^\/admin\/gear-categories/, 'gear-categories'],
  [/^\/admin\/archive/, 'archive'],
  [/^\/admin\/audit/, 'audit-log'],
  [/^\/admin\/settings/, 'settings'],
  [/^\/admin\/preview/, 'role-preview'],
];

export function helpSectionFor(pathname: string): string {
  // A race's own pages: /races/<id>/<page>/...
  const race = /^\/races\/[^/]+(?:\/([^/]+))?/.exec(pathname);
  if (race && race[0] !== '/races/new') {
    const section = RACE_PAGES[race[1] ?? ''];
    if (section) return section;
  }
  return PAGES.find(([pattern]) => pattern.test(pathname))?.[1] ?? 'getting-started';
}

/** Every section a page can open, for the test that keeps this list and the guide in step. */
export const HELP_TARGETS = [
  'getting-started',
  ...new Set([...Object.values(RACE_PAGES), ...PAGES.map(([, id]) => id)]),
];
