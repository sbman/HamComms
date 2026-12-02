import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

async function mockHealthyApi(page: Page) {
  await page.route('**/api/health', (route) =>
    route.fulfill({ json: { status: 'ok', app: 'RaceOrg', database: 'ok' } }),
  );
}

/** WCAG 2.2 AA checks, including color contrast, in a real browser (NFR-1.3, TR-9.2). */
async function expectAccessible(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  const serious = results.violations
    .filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .map((v) => `${v.id}: ${v.help} (${v.nodes.map((n) => n.target.join(' ')).join(', ')})`);
  expect(serious).toEqual([]);
}

test.beforeEach(async ({ page }) => {
  await mockHealthyApi(page);
});

for (const theme of ['dark', 'light'] as const) {
  test(`home page is accessible in ${theme} mode`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme });
    await page.goto('/');

    await expect(page.getByRole('heading', { level: 1, name: 'My assignments' })).toBeVisible();
    await expect(page.getByText('ONLINE')).toBeVisible();
    await expectAccessible(page);
  });

  test(`component gallery is accessible in ${theme} mode`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme });
    await page.goto('/dev/gallery');

    await expect(page.getByRole('heading', { level: 1, name: 'Component gallery' })).toBeVisible();
    await expectAccessible(page);
  });
}

test('navigation shows the right layout for the screen size', async ({ page, isMobile }) => {
  await page.goto('/mine');
  const nav = page.getByRole('navigation', { name: 'Main' });

  // Only one of the two navigation bars is visible at a time.
  await expect(nav).toHaveCount(1);
  await nav.getByRole('link', { name: 'Calendar' }).click();

  await expect(page).toHaveURL(/\/calendar$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Calendar' })).toBeVisible();
  if (isMobile) {
    const box = await nav.boundingBox();
    expect(box?.y).toBeGreaterThan(page.viewportSize()!.height / 2); // bottom navigation
  }
});

test('theme choice is remembered across visits', async ({ page }) => {
  await page.goto('/mine');
  await page.getByRole('button', { name: 'Light' }).click();
  await page.reload();

  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await expect(page.getByRole('button', { name: 'Light' })).toHaveAttribute('aria-pressed', 'true');
});

test('the VFO knob turns with the mouse wheel without scrolling the page', async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, 'No mouse wheel on phones; covered by the step keys.');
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
  for (const path of ['/mine', '/dev/gallery']) {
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
