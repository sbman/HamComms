import { expect, test, type Page } from '@playwright/test';
import { expectAccessible, SEEDED, signInWithForm } from './helpers.ts';

// Accessibility audit (NFR-1.3, TR-9.5): every main page, with real data, in
// both themes, checked with axe for WCAG 2.2 AA including color contrast.
// Screen-reader checks of the key journeys are done by hand.

const RACE_PAGES = [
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
  '/mine',
  '/mine/history',
  '/races',
  '/calendar',
  '/reports',
  '/profile',
  '/profile/gear',
  '/admin/invitations',
  '/admin/users',
  '/admin/operators',
  '/admin/gear-categories',
  '/admin/archive',
  '/admin/audit',
  '/admin/settings',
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

    await page.goto('/races');
    await page.getByRole('link', { name: 'Ridgeline 100K' }).first().click();
    await expect(page).toHaveURL(/\/races\/[0-9a-f-]{36}$/);
    const race = new URL(page.url()).pathname;

    for (const path of [...PAGES, ...RACE_PAGES.map((p) => race + p)]) {
      await test.step(path, async () => {
        await page.goto(path);
        await settle(page);
        await expectAccessible(page);
      });
    }
  });
}
