import { expect, test, type Page } from '@playwright/test';
import { expectAccessible, SEEDED, signInWithForm } from './helpers.ts';

// Accessibility audit (NFR-1.3, TR-9.5): every main page, with real data, in
// both themes, checked with axe for WCAG 2.2 AA including color contrast.
// Screen-reader checks of the key journeys are done by hand.

const EVENT_PAGES = [
  '',
  '/stations',
  '/frequencies',
  '/documentation',
  '/guidelines',
  '/request',
  '/coverage',
  '/requests',
  '/team',
  '/schedule',
  '/reports',
];
const PAGES = [
  '/home',
  '/home/history',
  '/home/invite',
  '/groups/mine',
  '/groups/find',
  '/groups/new',
  '/events/mine',
  '/events/calendar',
  '/events/search',
  '/reports',
  '/profile',
  '/profile/gear',
  '/profile/location',
  '/profile/security',
  '/admin',
  '/admin/invitations',
  '/admin/import',
  '/admin/requests',
  '/admin/users',
  '/admin/operators',
  '/admin/gear-categories',
  '/admin/archive',
  '/admin/audit',
  '/admin/settings',
  '/admin/terms',
  '/admin/privacy',
  '/admin/retention',
  '/admin/usage',
  '/admin/member-reports',
  '/terms',
  '/privacy',
  '/about',
  '/admin/preview',
];

async function settle(page: Page) {
  await page.waitForLoadState('networkidle');
  await expect(page.locator('main h1').first()).toBeVisible();
  await expect(page.getByText(/^Loading…$/)).toHaveCount(0);
}

for (const theme of ['dark', 'light'] as const) {
  test(`NFR-1.3 every page passes the automated WCAG 2.2 AA checks in ${theme} mode`, async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await page.emulateMedia({ colorScheme: theme });
    await signInWithForm(page, SEEDED.admin);

    await page.goto('/events/search');
    await page.getByRole('link', { name: 'Ridgeline 100K' }).first().click();
    await expect(page).toHaveURL(/\/events\/[0-9a-f-]{36}$/);
    const event = new URL(page.url()).pathname;

    for (const path of [...PAGES, ...EVENT_PAGES.map((p) => event + p)]) {
      await test.step(path, async () => {
        await page.goto(path);
        await settle(page);
        await expectAccessible(page);
      });
    }
  });
}
