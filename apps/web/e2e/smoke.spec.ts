import { expect, test, type Page } from '@playwright/test';
import { expectAccessible, PRODUCTION_BUILD } from './helpers.ts';

// Layout and accessibility checks with the API faked, so they run without a database.
// Full-stack journeys are in fullstack.spec.ts.

const OPERATOR = {
  id: 'user-1',
  email: 'parker@example.org',
  fullName: 'Parker Operator',
  callsign: 'N2OPA',
  kind: 'operator',
  isAdmin: false,
  isEventAdmin: false,
  ownedEventIds: [],
  coordinatorEventIds: [],
  organizerEventIds: [],
  contactSharing: true,
  themePreference: 'system',
};

async function fakeSession(page: Page, user: object | null) {
  await page.route('**/api/v1/auth/session', (route) => route.fulfill({ json: { user } }));
}

test.beforeEach(async ({ page }) => {
  await page.route('**/api/health', (route) =>
    route.fulfill({ json: { status: 'ok', app: 'HamComms', database: 'ok' } }),
  );
  await page.route('**/api/dev/personas', (route) => route.fulfill({ status: 404, json: {} }));
  await page.route('**/api/v1/events', (route) =>
    route.fulfill({
      json: {
        events: [
          {
            id: '0198a000-0000-7000-8000-0000000000a1',
            name: 'Ridgeline 100K Trail Ultramarathon',
            startDate: '2027-06-14',
            endDate: '2027-06-15',
            timeZone: 'America/Denver',
            venue: 'Ridgeline Trailhead and county forest roads',
            status: 'open',
            stationCount: 6,
            slotCount: 12,
            myRoles: ['coordinator'],
            myRequest: null,
          },
        ],
      },
    }),
  );
  await page.route('**/api/v1/home', (route) =>
    route.fulfill({
      json: {
        invitationsReceived: { events: [], groups: [] },
        eventsManaged: { items: [], total: 0 },
        invitationsSent: { items: [], total: 0 },
        groups: {
          items: [
            {
              id: 'g1',
              name: 'Front Range Volunteers',
              kind: 'team',
              role: 'member',
              waitingRequests: null,
            },
          ],
          total: 1,
        },
      },
    }),
  );
  await fakeSession(page, OPERATOR);
});

for (const theme of ['dark', 'light'] as const) {
  test(`home page is accessible in ${theme} mode`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme });
    await page.goto('/');

    await expect(page.getByRole('heading', { level: 1, name: 'Home' })).toBeVisible();
    // FR-22: the sections, in panels; System status is for Administrators only.
    await expect(page.getByRole('region', { name: 'My assignments' })).toBeVisible();
    await expect(page.getByRole('region', { name: 'My groups' })).toContainText(
      'Front Range Volunteers',
    );
    await expect(page.getByText('ONLINE')).toHaveCount(0);
    await expectAccessible(page);
  });

  test(`FR-20.1 the public landing page is accessible in ${theme} mode`, async ({ page }) => {
    await fakeSession(page, null);
    await page.route('**/api/v1/public/events*', (route) =>
      route.fulfill({
        json: {
          events: [
            {
              key: 'e1',
              eventTypeName: 'Foot race',
              countryCode: 'US',
              regionName: 'Colorado',
              county: 'Clear Creek County',
              month: '2027-06',
              days: 1,
              stationCount: 7,
              positions: 14,
              openPositions: 5,
              gearNeeded: ['Generator'],
              requestsOpen: true,
            },
          ],
        },
      }),
    );
    await page.emulateMedia({ colorScheme: theme });
    await page.goto('/');
    await expect(page.getByRole('list', { name: 'Upcoming events' })).toBeVisible();
    await expectAccessible(page);
  });

  test(`sign-in page is accessible in ${theme} mode`, async ({ page }) => {
    await fakeSession(page, null);
    await page.emulateMedia({ colorScheme: theme });
    await page.goto('/login');

    await expect(page.getByRole('heading', { level: 1, name: 'Sign in' })).toBeVisible();
    await expectAccessible(page);
  });

  test(`component gallery is accessible in ${theme} mode`, async ({ page }) => {
    test.skip(PRODUCTION_BUILD, 'The gallery exists only in development builds.');
    await page.emulateMedia({ colorScheme: theme });
    await page.goto('/dev/gallery');

    await expect(page.getByRole('heading', { level: 1, name: 'Component gallery' })).toBeVisible();
    await expectAccessible(page);
  });
}

test('navigation shows the right layout for the screen size', async ({ page, isMobile }) => {
  await page.goto('/home');
  const nav = page.getByRole('navigation', { name: 'Main' });

  // Only one of the two navigation bars is visible at a time.
  await expect(nav).toHaveCount(1);
  await nav.getByRole('link', { name: 'Events' }).click();

  await expect(page).toHaveURL(/\/events\/(mine|search)$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Events' })).toBeVisible();
  if (isMobile) {
    const box = await nav.boundingBox();
    expect(box?.y).toBeGreaterThan(page.viewportSize()!.height / 2); // bottom navigation
  }
  // The top bar (theme switch, profile menu) wraps rather than widening the page.
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});

test('signed out, the theme choice is remembered in this browser', async ({ page }) => {
  await fakeSession(page, null);
  await page.goto('/login');
  await page.getByRole('button', { name: 'Light' }).click();
  await page.reload();

  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await expect(page.getByRole('button', { name: 'Light' })).toHaveAttribute('aria-pressed', 'true');
});

test('signed in, the theme saved on the profile is used', async ({ page }) => {
  await fakeSession(page, { ...OPERATOR, themePreference: 'light' });
  await page.goto('/home');

  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
});

test('the VFO knob turns with the mouse wheel without scrolling the page', async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, 'No mouse wheel on phones; covered by the step keys.');
  test.skip(
    PRODUCTION_BUILD,
    'Uses the component gallery, which exists only in development builds.',
  );
  await page.goto('/dev/gallery');
  const knob = page.getByRole('slider', { name: 'Time cursor (dark)' });
  await knob.scrollIntoViewIfNeeded();
  const before = await page.evaluate(() => window.scrollY);

  await knob.hover();
  await page.mouse.wheel(0, -100);

  await expect(knob).toHaveAttribute('aria-valuenow', '7');
  expect(await page.evaluate(() => window.scrollY)).toBe(before);
});

test('pages work at 360 px wide without horizontal scrolling (NFR-1.2)', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  for (const path of [
    '/home',
    '/dev/gallery',
    '/profile',
    '/events',
    '/events/mine',
    '/events/calendar?view=list',
    '/events/calendar?view=month&month=2027-06',
    '/profile/security',
  ]) {
    await page.goto(path);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow, `horizontal overflow on ${path}`).toBeLessThanOrEqual(0);
  }
});

test('unknown addresses show the not-found page', async ({ page }) => {
  await page.goto('/no/such/page');
  await expect(page.getByRole('heading', { name: 'No signal' })).toBeVisible();
});

test('NFR-1.8 profile keys with two-line labels fit and line up', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto('/profile');
  const keys = page.getByRole('group', { name: 'Profile sections' }).getByRole('link');
  await expect(keys).toHaveCount(4);
  const boxes = await keys.evaluateAll((links) =>
    links.map((l) => ({
      top: l.getBoundingClientRect().top,
      height: l.getBoundingClientRect().height,
      overflow: l.scrollHeight - l.clientHeight,
    })),
  );
  for (const box of boxes) expect(box.overflow).toBeLessThanOrEqual(0);
  // Keys on the same row are the same height.
  const rows = new Map<number, number[]>();
  for (const b of boxes)
    rows.set(Math.round(b.top), [...(rows.get(Math.round(b.top)) ?? []), b.height]);
  for (const heights of rows.values()) expect(new Set(heights.map(Math.round)).size).toBe(1);
});

for (const width of [393, 360]) {
  test(`NFR-1.9 the top bar stays on one row at ${width} px, its menu on screen with the theme keys`, async ({
    page,
  }) => {
    // An Administrator has the most top-bar controls (Help as well as About).
    await fakeSession(page, {
      ...OPERATOR,
      isAdmin: true,
      fullName: 'Avery Administrator',
      callsign: 'N0ADMIN',
    });
    await page.setViewportSize({ width, height: 786 });
    await page.goto('/home');
    const header = page.getByRole('banner');
    const account = header.getByRole('button', { name: /^Account menu/ });
    await expect(account).toBeVisible();
    // One row: every control sits within one line's height, and the account menu is at the right.
    const headerBox = (await header.boundingBox())!;
    expect(headerBox.height).toBeLessThan(70);
    const accountBox = (await account.boundingBox())!;
    expect(accountBox.x + accountBox.width).toBeGreaterThan(width - 30);
    // The theme buttons aren't in the top bar at this width.
    await expect(header.getByRole('group', { name: 'Theme' })).toHaveCount(0);

    await account.click();
    const theme = header.getByRole('group', { name: 'Theme' });
    await expect(theme).toBeVisible();
    const panel = page.locator(`#${await account.getAttribute('aria-controls')}`);
    const box = (await panel.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(width);
    await theme.getByRole('button', { name: 'Light' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await expectAccessible(page);
  });
}

test('NFR-1.9 wider screens keep the theme buttons in the top bar', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.goto('/home');
  const header = page.getByRole('banner');
  await expect(header.getByRole('group', { name: 'Theme' })).toBeVisible();
  await header.getByRole('button', { name: /^Account menu/ }).click();
  await expect(header.getByRole('group', { name: 'Theme' })).toHaveCount(1);
});
