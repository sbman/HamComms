import { expect, test } from '@playwright/test';
import { expectAccessible, SEEDED, signInWithForm, waitForEmail } from './helpers.ts';

// Full-stack journeys against the real API, database and Mailpit. They need the
// development services running, migrated and seeded (global-setup.ts seeds).

test('FR-2.2 FR-2.8 an operator signs in and out', async ({ page }) => {
  await signInWithForm(page, SEEDED.operator);

  const nav = page.getByRole('navigation', { name: 'Main' });
  await expect(nav.getByText('N2OPA')).toBeVisible();
  await expect(nav.getByText('Administration')).toHaveCount(0);

  await nav.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Sign in' })).toBeVisible();
  await page.goto('/profile');
  await expect(page).toHaveURL(/\/login\?next=%2Fprofile$/);
});

test('a wrong password shows an error and keeps the visitor signed out', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Email').fill(SEEDED.operator);
  await page.getByLabel('Password').fill('definitely-not-it');
  await page.getByRole('button', { name: 'Sign in' }).click();

  await expect(page.getByRole('alert')).toContainText('Email or password is incorrect');
});

test('FR-3 an Administrator invites an operator, who accepts and is signed in', async ({
  page,
  request,
}) => {
  // This domain is cleaned up by `pnpm db:seed`, which runs before every test run.
  const email = `new.operator.${Date.now()}@e2e.raceorg.test`;
  const callsign = `N${Date.now().toString(36).slice(-4).toUpperCase()}`;

  await signInWithForm(page, SEEDED.admin);
  await page.getByRole('link', { name: 'Invitations' }).click();
  await page.getByLabel('Email addresses').fill(email);
  await page.getByRole('button', { name: 'Send invitations' }).click();
  await expect(page.getByText('1 invitation sent.')).toBeVisible();
  await expect(page.getByRole('row').filter({ hasText: email })).toBeVisible();
  await expectAccessible(page);

  const body = await waitForEmail(request, email);
  const link = body.match(/https?:\/\/\S*accept-invitation\?token=[\w-]+/)?.[0];
  expect(link).toBeTruthy();
  const { pathname, search } = new URL(link!);

  await page
    .getByRole('navigation', { name: 'Main' })
    .getByRole('button', { name: 'Sign out' })
    .click();
  await page.goto(pathname + search);
  await expect(page.getByText(/invited to .* as an Operator/)).toBeVisible();
  await page.getByLabel('Full name').fill('Sam Newcomer');
  await page.getByLabel('Callsign').fill(callsign.toLowerCase());
  await page.getByLabel('Mobile phone').fill('(555) 010-0199');
  await page.getByLabel('Password', { exact: true }).fill('a-long-radio-phrase');
  await page.getByLabel('Confirm password').fill('a-long-radio-phrase');
  await page.getByRole('button', { name: 'Create account' }).click();

  await expect(page.getByRole('heading', { level: 1, name: 'My assignments' })).toBeVisible();
  await page.goto('/profile');
  await expect(page.getByRole('main').getByText(callsign, { exact: true })).toBeVisible();
});

test('TR-12.5 the development role switcher signs in as each role', async ({ page }) => {
  const switcher = page.locator('header details > summary');
  await page.goto('/login');
  await expect(switcher).toContainText('Signed out');
  await switcher.click();
  await page.getByRole('button', { name: /Casey Coordinator/ }).click();

  const nav = page.getByRole('navigation', { name: 'Main' });
  await expect(nav.getByText('N1CRD')).toBeVisible();
  await expect(nav.getByRole('link', { name: /Invitations/ })).toBeVisible();
  await expect(nav.getByRole('link', { name: /Users/ })).toHaveCount(0);

  // Switch straight to another role without signing out.
  await expect(switcher).toContainText('N1CRD');
  await switcher.click();
  await page.getByRole('button', { name: /Oakley Organizer/ }).click();
  await expect(nav.getByText('Race Organizer')).toBeVisible();
  await page.goto('/admin/users');
  await expect(page.getByText('Not available')).toBeVisible();
});

test('FR-7.5 FR-8.4 an operator updates their profile and adds gear', async ({ page }) => {
  await signInWithForm(page, SEEDED.operator);
  await page.goto('/profile');

  await page.getByLabel('T-shirt size').selectOption('XL');
  await page.getByLabel('License class (optional)').selectOption('General');
  await page.getByRole('button', { name: 'Save profile' }).click();
  await expect(page.getByText('Profile saved.')).toBeVisible();
  await expectAccessible(page);

  await page.getByRole('link', { name: /Gear/ }).click();
  await expect(page.getByRole('list', { name: 'My gear' })).toContainText('Dual-band mobile, 50 W');
  await page.getByRole('button', { name: 'Add gear' }).click();
  await page.getByLabel('Category').selectOption('Solar panel');
  await page.getByLabel('Description').fill('100 W folding panel');
  await page.getByRole('button', { name: 'Add to my gear' }).click();

  await expect(page.getByRole('list', { name: 'My gear' })).toContainText('100 W folding panel');

  // Radio categories ask for bands, modes and power; other gear doesn't (FR-8.3).
  await page.getByRole('button', { name: 'Add gear' }).click();
  await page.getByLabel('Category').selectOption('First aid kit');
  await expect(page.getByLabel('Power output (watts)')).toHaveCount(0);
  await page.getByLabel('Category').selectOption('GMRS repeater');
  await page.getByLabel('Description').fill('Portable GMRS repeater');
  await page.getByRole('button', { name: 'GMRS', exact: true }).click();
  await page.getByLabel('Power output (watts)').fill('20');
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Add to my gear' }).click();
  await expect(page.getByRole('list', { name: 'My gear' })).toContainText('GMRS · 20 W');
  await expectAccessible(page);

  await page.reload();
  await page.getByRole('link', { name: /Details/ }).click();
  await expect(page.getByLabel('T-shirt size')).toHaveValue('XL');
});

test('FR-8.5 an Administrator finds operators by gear', async ({ page }) => {
  await signInWithForm(page, SEEDED.admin);
  await page.getByRole('link', { name: 'Operators' }).click();

  await page.getByLabel('Has gear').selectOption('HF radio');
  const table = page.getByRole('table', { name: 'Operators' });
  await expect(table.getByRole('row')).toHaveCount(2); // header + one operator
  await expect(table).toContainText('N3OPB');
  await expectAccessible(page);

  await table.getByRole('link', { name: 'N3OPB' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'N3OPB' })).toBeVisible();
  await expect(page.getByRole('list', { name: /Gear of/ })).toContainText('HF transceiver, 100 W');
  await expect(page.getByLabel('Email (sign-in)')).toHaveValue('operator2@raceorg.test');
});
