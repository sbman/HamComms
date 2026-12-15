import { expect, test, type Page } from '@playwright/test';
import { PRODUCTION_BUILD, SEEDED, signInWithForm } from './helpers.ts';

// The production build under its real Content-Security-Policy (TR-5.14,
// TR-11.1). Runs only with `pnpm test:e2e:prod`, where the bundled API serves
// the built web app.

test.skip(!PRODUCTION_BUILD, 'production build only');

/** Collects CSP violations and uncaught errors on the page. */
function watch(page: Page) {
  const problems: string[] = [];
  page.on('console', (m) => {
    if (/Content.Security.Policy/i.test(m.text())) problems.push(`CSP: ${m.text()}`);
  });
  page.on('pageerror', (e) => problems.push(`Error: ${e.message}`));
  return problems;
}

const PAGES = [
  '/mine',
  '/races',
  '/calendar',
  '/reports',
  '/profile',
  '/profile/gear',
  '/admin/users',
  '/admin/settings',
  '/admin/audit',
  '/admin/preview',
];
const RACE_PAGES = ['', '/stations', '/documentation', '/coverage', '/team', '/schedule'];

test('TR-5.14 TR-11.1 the production build works under its strict Content-Security-Policy', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const problems = watch(page);
  const response = await page.goto('/login');
  expect(response?.headers()['content-security-policy']).toMatch(/script-src 'self' [^;]*'sha256-/);
  await signInWithForm(page, SEEDED.admin);

  await page.goto('/races');
  await page.getByRole('link', { name: 'Ridgeline 100K' }).first().click();
  await expect(page).toHaveURL(/\/races\/[0-9a-f-]{36}$/);
  const race = new URL(page.url()).pathname;

  for (const path of [...PAGES, ...RACE_PAGES.map((p) => race + p)]) {
    await test.step(path, async () => {
      await page.goto(path);
      await page.waitForLoadState('networkidle');
      await expect(page.locator('main h1').first()).toBeVisible();
    });
  }

  // The rich-text editor and the PDF are loaded on demand (TR-2.9, FR-12.6).
  await page.goto(`${race}/documentation`);
  await page.getByRole('button', { name: 'Edit documentation' }).click();
  await expect(page.locator('.ProseMirror').first()).toBeVisible();
  await page.goto(`${race}/schedule`);
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download PDF' }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/\.pdf$/);

  expect(problems).toEqual([]);
});
