import { expect, test, type Page } from '@playwright/test';
import { PRODUCTION_BUILD, SEEDED, signInWithForm } from './helpers.ts';

// The production build under its real Content-Security-Policy (TR-5.14,
// TR-11.1). Runs only with `pnpm test:e2e:prod`, where the bundled API serves
// the built web app.

test.skip(!PRODUCTION_BUILD, 'production build only');

/** Collects CSP violations and uncaught errors on the page. */
async function watch(page: Page) {
  const problems: string[] = [];
  page.on('console', (m) => {
    if (/Content.Security.Policy/i.test(m.text())) problems.push(`CSP: ${m.text()}`);
  });
  // Some violations never reach the console, e.g. a blocked `new Function` that
  // the code catches; the page's own violation event reports every one.
  await page.exposeFunction('reportCspViolation', (text: string) =>
    problems.push(`CSP event: ${text}`),
  );
  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (e) => {
      const report = (window as unknown as { reportCspViolation: (t: string) => void })
        .reportCspViolation;
      report(`${e.effectiveDirective} blocked ${e.blockedURI} at ${e.sourceFile}:${e.lineNumber}`);
    });
  });
  page.on('pageerror', (e) => problems.push(`Error: ${e.message}`));
  return problems;
}

const PAGES = [
  '/home',
  '/events/mine',
  '/events/calendar',
  '/events/search',
  '/reports',
  '/profile',
  '/profile/gear',
  '/profile/security',
  '/admin',
  '/admin/users',
  '/admin/settings',
  '/admin/audit',
  '/admin/preview',
  '/admin/agreement',
];
const EVENT_PAGES = ['', '/stations', '/documentation', '/coverage', '/team', '/schedule'];

test('TR-5.14 TR-11.1 the production build works under its strict Content-Security-Policy', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const problems = await watch(page);
  const response = await page.goto('/login');
  expect(response?.headers()['content-security-policy']).toMatch(/script-src 'self' [^;]*'sha256-/);
  await signInWithForm(page, SEEDED.admin);

  await page.goto('/events/search');
  await page.getByRole('link', { name: 'Ridgeline 100K' }).first().click();
  await expect(page).toHaveURL(/\/events\/[0-9a-f-]{36}$/);
  const event = new URL(page.url()).pathname;

  for (const path of [...PAGES, ...EVENT_PAGES.map((p) => event + p)]) {
    await test.step(path, async () => {
      await page.goto(path);
      await page.waitForLoadState('networkidle');
      await expect(page.locator('main h1').first()).toBeVisible();
    });
  }

  // The rich-text editor and the PDF are loaded on demand (TR-2.9, FR-12.6), as the
  // event's Event Administrator (an Administrator doesn't edit events, FR-1.19).
  await page.context().clearCookies();
  await signInWithForm(page, SEEDED.eventAdmin);
  for (const path of ['/events/mine', '/profile/event-admin']) {
    await page.goto(path);
    await expect(page.locator('main h1').first()).toBeVisible();
  }
  await page.goto(`${event}/documentation`);
  await page.getByRole('button', { name: 'Edit documentation' }).click();
  await expect(page.locator('.ProseMirror').first()).toBeVisible();
  await page.goto(`${event}/schedule`);
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download PDF' }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/\.pdf$/);

  expect(problems).toEqual([]);
});

test('the production build serves the third-party licence notices and links the source code', async ({
  page,
  request,
}) => {
  const notices = await request.get('/third-party-licenses.txt');
  expect(notices.ok()).toBe(true);
  expect(notices.headers()['content-type']).toContain('text/plain');
  const text = await notices.text();
  expect(text).toContain('HamComms: third-party software notices');
  // The fonts' SIL Open Font License travels with the font files.
  expect(text).toContain('SIL Open Font License');
  await page.goto('/about');
  await expect(
    page.getByRole('main').getByRole('link', { name: 'Source code (opens in a new tab)' }),
  ).toHaveAttribute('href', /^https:\/\//);
});
