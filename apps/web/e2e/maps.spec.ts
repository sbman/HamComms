import { expect, test, type Page } from '@playwright/test';
import { expectAccessible, SEEDED, signInWithForm } from './helpers.ts';

/**
 * Maps (FR-4.25, FR-5.8, FR-5.12, TR-13.12). They need map data: in
 * development, `pnpm maps:dev-tiles` downloads Colorado, where the seed's
 * events are. Without it (as in CI) maps are off and these are skipped; the
 * other journeys prove everything works without maps (NFR-1.10).
 */
test.beforeEach(async ({ request }) => {
  const branding = await (await request.get('/api/v1/branding')).json();
  test.skip(!branding.map, 'No map data configured (pnpm maps:dev-tiles)');
});

/** Fails the test on anything the page's CSP refused, or the map couldn't load. */
function watchErrors(page: Page) {
  const errors: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(e.message));
  return errors;
}

/** The map whose canvas (MapLibre makes it a region) has this name. */
const mapNamed = (page: Page, name: string | RegExp) =>
  page.locator('.maplibregl-map').filter({ has: page.getByRole('region', { name }) });

async function openStations(page: Page) {
  await page.goto('/events/search');
  await page.getByRole('link', { name: 'Ridgeline 100K' }).first().click();
  await expect(page).toHaveURL(/\/events\/[0-9a-f-]{36}$/);
  await page.goto(`${new URL(page.url()).pathname}/stations`);
}

test('FR-5.8 FR-5.12 an event’s stations on a map, and a station’s point chosen on one', async ({
  page,
}) => {
  const errors = watchErrors(page);
  await signInWithForm(page, SEEDED.eventAdmin);
  await openStations(page);

  const map = mapNamed(page, /Map of Ridgeline 100K’s stations/);
  await expect(map.locator('canvas')).toBeVisible();
  await expect(map.locator('.map-marker')).toHaveCount(5);
  await expect(map.locator('.map-marker-net')).toHaveText('00');
  await expect(page.getByText('5 of 6 stations on the map')).toBeVisible();
  await expect(map.getByText('© OpenStreetMap contributors')).toBeVisible();
  await expectAccessible(page);

  await page.getByRole('button', { name: 'Edit Last Chance' }).click();
  const picker = mapNamed(page, 'Map for the station’s place');
  await expect(picker.locator('canvas')).toBeVisible();
  // The other stations are shown faintly to place it among them.
  await expect(picker.locator('.map-marker-faint')).toHaveCount(5);
  const latitude = page.getByLabel('Latitude (optional)');
  await expect(latitude).toHaveValue('');
  await picker.locator('canvas').click({ position: { x: 60, y: 60 } });
  await expect(latitude).not.toHaveValue('');
  await expect(picker.locator('.map-marker-point')).toHaveCount(1);
  await expect(page.getByText(/^Point on the map: /)).toBeVisible();
  // The keyboard way: move the map, then use its centre.
  await page.getByRole('button', { name: 'Use the map’s centre' }).click();
  await expect(latitude).toHaveValue(/^39\.\d+/);
  await page.getByRole('button', { name: 'Save station' }).click();
  await expect(map.locator('.map-marker')).toHaveCount(6);

  // Put it back for other tests and later runs.
  await page.getByRole('button', { name: 'Edit Last Chance' }).click();
  await latitude.fill('');
  await page.getByLabel('Longitude (optional)').fill('');
  await page.getByRole('button', { name: 'Save station' }).click();
  await expect(map.locator('.map-marker')).toHaveCount(5);

  expect(errors.filter((e) => /Content Security Policy|maplibre|pmtiles/i.test(e))).toEqual([]);
});

test('FR-4.25 a member’s home location can be confirmed on a map', async ({ page }) => {
  await signInWithForm(page, SEEDED.operator);
  await page.goto('/profile/location');
  await page.getByRole('button', { name: 'Change home location' }).click();
  const picker = mapNamed(page, /Map: Town, or postal code/);
  await expect(picker.locator('canvas')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Use this place' })).toBeDisabled();
  await picker.locator('canvas').click();
  await expect(page.getByRole('button', { name: 'Use this place' })).toBeEnabled();
  await expectAccessible(page);
});
