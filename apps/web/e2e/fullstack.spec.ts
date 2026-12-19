import { devices, expect, test } from '@playwright/test';
import {
  expectAccessible,
  openFromProfileMenu,
  PRODUCTION_BUILD,
  SEED_PASSWORD,
  SEEDED,
  signInWithForm,
  signOut,
  totpCode,
  waitForEmail,
} from './helpers.ts';

// Full-stack journeys against the real API, database and Mailpit. They need the
// development services running, migrated and seeded (global-setup.ts seeds).

test('FR-2.2 FR-2.8 an operator signs in and out', async ({ page }) => {
  await signInWithForm(page, SEEDED.operator);

  const nav = page.getByRole('navigation', { name: 'Main' });
  const account = page.getByRole('button', { name: /^Account menu/ });
  await expect(account).toContainText('N2OPA');
  await expect(nav.getByText('Administration')).toHaveCount(0);
  // Help is for Administrators only.
  await expect(page.getByRole('banner').getByRole('link', { name: /^Help/ })).toHaveCount(0);

  // The profile menu shows who is signed in, and leads to Profile and Sign out.
  await account.click();
  await expect(account).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByText('operator1@hamcomms.test')).toBeVisible();
  await expectAccessible(page);
  await page.keyboard.press('Escape');
  await expect(account).toHaveAttribute('aria-expanded', 'false');
  await expect(account).toBeFocused();
  await account.click();
  await page.getByRole('banner').getByRole('link', { name: 'Profile', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Profile' })).toBeVisible();
  await signOut(page);
  await page.goto('/profile');
  await expect(page).toHaveURL(/\/login\?next=%2Fprofile$/);
});

test('a wrong password shows an error and keeps the visitor signed out', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Email').fill(SEEDED.operator);
  await page.getByLabel('Password').fill('definitely-not-it');
  // FR-2.10: the password can be shown, and is hidden again when the form is sent.
  await page.getByRole('button', { name: 'Show password' }).click();
  await expect(page.getByLabel('Password')).toHaveAttribute('type', 'text');
  await page.getByRole('button', { name: 'Sign in' }).click();

  await expect(page.getByRole('alert')).toContainText('Email or password is incorrect');
  await expect(page.getByLabel('Password')).toHaveAttribute('type', 'password');
});

test('FR-3 an Administrator invites an operator, who accepts and is signed in', async ({
  page,
  request,
}) => {
  // This domain is cleaned up by `pnpm db:seed`, which runs before every test run.
  const email = `new.operator.${Date.now()}@e2e.hamcomms.test`;
  const callsign = `N${Date.now().toString(36).slice(-4).toUpperCase()}`;

  await signInWithForm(page, SEEDED.admin);
  await openFromProfileMenu(page, 'Administration');
  await page.getByRole('main').getByRole('link', { name: 'Invitations' }).click();
  await page.getByLabel('Email addresses').fill(email);
  await page.getByRole('button', { name: 'Send invitations' }).click();
  await expect(page.getByText('1 invitation sent.')).toBeVisible();
  await expect(page.getByRole('row').filter({ hasText: email })).toBeVisible();
  await expectAccessible(page);

  const body = await waitForEmail(request, email);
  const link = body.match(/https?:\/\/\S*accept-invitation\?token=[\w-]+/)?.[0];
  expect(link).toBeTruthy();
  const { pathname, search } = new URL(link!);

  await signOut(page);
  await page.goto(pathname + search);
  await expect(page.getByText(/invited to .* as an Operator/)).toBeVisible();
  // Two screens: the email (typed again) and password first, so password
  // managers save the email as the username; then the profile.
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill('a-long-radio-phrase');
  await page.getByLabel('Confirm password').fill('a-long-radio-phrase');
  // FR-21.2: the terms of use, accepted on the first screen.
  await expect(page.getByRole('article', { name: /Terms of use, version/ })).toBeVisible();
  await page.getByRole('checkbox', { name: /accept the terms of use/ }).check();
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('heading', { name: 'Step 2 of 2: Your details' })).toBeFocused();
  await page.getByLabel('Full name').fill('Sam Newcomer');
  await page.getByLabel('Callsign').fill(callsign.toLowerCase());
  await page.getByLabel('Mobile phone').fill('(555) 010-0199');
  await page.getByLabel('T-shirt size').selectOption('L');
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Create account' }).click();

  await expect(page.getByRole('heading', { level: 1, name: 'Home' })).toBeVisible();
  await page.goto('/profile');
  await expect(page.getByRole('main').getByText(callsign, { exact: true })).toBeVisible();
});

test('FR-18.1 FR-18.2 FR-18.7 a visitor asks to join, confirms by email, and an Administrator approves the request', async ({
  page,
  request,
}) => {
  // A Canadian licence is never looked up (TR-13.5), so no outside service is
  // asked, whichever process (this test server or a running `pnpm dev`, which
  // share the job queue) takes the job; with no voucher it goes to review.
  const email = `asker.${Date.now()}@e2e.hamcomms.test`;
  const callsign = `VE3${Date.now().toString(36).slice(-3).toUpperCase()}`;

  await page.goto('/login');
  await page.getByRole('link', { name: 'request an invitation' }).click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Request an invitation' }),
  ).toBeVisible();
  await page.getByLabel('Full name').fill('Riley Asker');
  await page.getByLabel('Callsign', { exact: true }).fill(callsign);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Country of your licence').selectOption('CA');
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Send request' }).click();
  await expect(page.getByRole('heading', { name: 'Check your email' })).toBeVisible();

  const confirmation = await waitForEmail(request, email, 'Confirm your request');
  const link = confirmation.match(/https?:\/\/\S*request-invitation\/confirm\?token=[\w-]+/)?.[0];
  expect(link).toBeTruthy();
  const { pathname, search } = new URL(link!);
  await page.goto(pathname + search);
  await expect(page.getByRole('heading', { name: 'Thank you' })).toBeVisible();

  await signInWithForm(page, SEEDED.admin);
  await openFromProfileMenu(page, 'Administration');
  await page.getByRole('main').getByRole('link', { name: 'Requests to join' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Requests to join' })).toBeVisible();
  const card = page.getByRole('listitem', { name: new RegExp(`Riley Asker ${callsign}`) });
  // The request is decided by a queued job, which may not have run yet.
  await expect(async () => {
    await page.goto('/admin/requests');
    await expect(card).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 20_000 });
  await expect(card.getByText(/Not checked/)).toBeVisible();
  await expectAccessible(page);
  await card.getByRole('button', { name: 'Approve and invite Riley Asker' }).click();
  await expect(card).toBeHidden();

  const invitation = await waitForEmail(request, email, 'invited');
  expect(invitation).toMatch(/accept-invitation\?token=/);
});

test('FR-18.6 a member vouches for someone who named them', async ({ page, request }) => {
  // The seed has Quinn Newcomer waiting for operator1 to vouch.
  const since = Date.now();
  await signInWithForm(page, SEEDED.operator);
  await page.getByRole('link', { name: 'Vouch or decline' }).click();
  await expect(page.getByText('We worked the Harbour Lights Parade together.')).toBeVisible();
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Vouch for Quinn Newcomer' }).click();
  await expect(page.getByText('Nobody is waiting for you to vouch for them')).toBeVisible();
  const invitation = await waitForEmail(request, 'requester1@hamcomms.test', 'invited', since);
  expect(invitation).toMatch(/Parker Operator|accept-invitation/);
});

test('FR-19.1 an operator finds open events within 50 miles that need gear they have', async ({
  page,
}) => {
  // operator1 lives in Golden (seeded) and has a battery and a mobile radio.
  await signInWithForm(page, SEEDED.operator);
  await page.getByRole('link', { name: 'Events', exact: true }).first().click();
  // /events first opens one of its tabs; then switch to Event Search.
  await expect(page).toHaveURL(/\/events\/(mine|search)$/);
  await page.getByRole('link', { name: /Event Search/ }).click();
  await expect(page).toHaveURL(/\/events\/search$/);
  const filters = page.getByRole('form', { name: 'Event filters' });
  await filters.getByLabel('Within (miles)').selectOption('50');
  const myGear = filters.getByRole('checkbox', { name: 'Needs gear I have' });
  await myGear.click();
  await expect(myGear).toBeChecked();
  const results = page.getByRole('list', { name: 'Events' });
  const ridgeline = results.getByRole('listitem').filter({ hasText: 'Ridgeline 100K' });
  await expect(ridgeline).toBeVisible();
  await expect(ridgeline.getByText(/mi away/)).toBeVisible();
  // Canyon Rim is about 200 miles away, and the Invite only exercise isn't theirs to find.
  await expect(results.getByText('Canyon Rim 50')).toHaveCount(0);
  await expectAccessible(page);
});

test('FR-20.2 FR-20.3 a visitor sees public summaries with no names, places or people', async ({
  page,
}) => {
  await page.goto('/');
  await expect(
    page.getByRole('heading', { level: 1, name: 'Radio volunteers for public events' }),
  ).toBeVisible();
  const list = page.getByRole('list', { name: 'Upcoming events' });
  await expect(list.getByRole('listitem').first()).toBeVisible();
  await expect(list.getByText(/Clear Creek County, Colorado/).first()).toBeVisible();
  const text = (await page.locator('main').textContent()) ?? '';
  for (const secret of [
    'Ridgeline',
    'Canyon Rim',
    'Coastal Comms',
    'Club Field Day',
    'Georgetown',
    'Trailhead',
    'Ellis',
    'N2OPA',
  ])
    expect(text).not.toContain(secret);
  await expectAccessible(page);
});

test('FR-8.5 an Event Administrator finds only operators who opted in', async ({ page }) => {
  await signInWithForm(page, SEEDED.eventAdmin);
  await page.goto('/events/search');
  await page.getByRole('link', { name: 'Ridgeline 100K' }).first().click();
  await expect(page).toHaveURL(/\/events\/[0-9a-f-]{36}$/);
  await page.goto(`${new URL(page.url()).pathname}/invitations`);
  const form = page.getByRole('form', { name: 'Find operators' });
  await form.getByLabel(/Within/).selectOption('50');
  await form.getByRole('button', { name: 'Search' }).click();
  const found = page.getByRole('table', { name: 'Operators found' });
  // operator2 (Idaho Springs) opted in; operator3 (Denver) didn't.
  await expect(found.getByText('Quinn Operator')).toBeVisible();
  await expect(found.getByText(/@hamcomms\.test/)).toHaveCount(0);
  await expect(found.getByRole('row').filter({ hasText: 'N4OPC' })).toHaveCount(0);
  await expectAccessible(page);
});

test('TR-12.5 the development role switcher signs in as each role', async ({ page }) => {
  test.skip(PRODUCTION_BUILD, 'The switcher exists only in development builds (TR-12.7).');
  const switcher = page.locator('header details > summary');
  await page.goto('/login');
  await expect(switcher).toContainText('Signed out');
  await switcher.click();
  await page.getByRole('button', { name: /Casey Coordinator/ }).click();

  const nav = page.getByRole('navigation', { name: 'Main' });
  const account = page.getByRole('button', { name: /^Account menu/ });
  await expect(account).toContainText('N1CRD');
  // FR-22.11: Manage is in the profile menu, not the side menu.
  await expect(nav.getByRole('link', { name: /Invitations/ })).toHaveCount(0);
  await account.click();
  await page.getByRole('banner').getByRole('link', { name: 'Manage' }).click();
  await expect(page.getByRole('main').getByRole('link', { name: 'Invitations' })).toBeVisible();
  await expect(page.getByRole('main').getByRole('link', { name: 'Users' })).toHaveCount(0);

  // Switch straight to another role without signing out.
  await expect(switcher).toContainText('N1CRD');
  await switcher.click();
  await page.getByRole('button', { name: /Oakley Organizer/ }).click();
  await expect(account).toContainText('Oakley Organizer');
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
  await openFromProfileMenu(page, 'Administration');
  await page.getByRole('main').getByRole('link', { name: 'Operators' }).click();

  await page.getByLabel('Has gear').selectOption('HF radio');
  const table = page.getByRole('table', { name: 'Operators' });
  await expect(table.getByRole('row')).toHaveCount(2); // header + one operator
  await expect(table).toContainText('N3OPB');
  await expectAccessible(page);

  await table.getByRole('link', { name: 'N3OPB' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'N3OPB' })).toBeVisible();
  await expect(page.getByRole('list', { name: /Gear of/ })).toContainText('HF transceiver, 100 W');
  await expect(page.getByLabel('Email (sign-in)')).toHaveValue('operator2@hamcomms.test');
});

test('FR-4.1 FR-5.1 FR-4.7 an Event Administrator sets up an event with stations, documentation and a file', async ({
  page,
}, testInfo) => {
  const name = `E2E Event ${testInfo.project.name} ${Date.now()}`;
  await signInWithForm(page, SEEDED.eventAdmin);
  await page.goto('/events/mine');
  await page.getByRole('link', { name: 'New event' }).click();
  await page.getByLabel('Event name').fill(name);
  await page.getByLabel('Kind of event').selectOption('Foot race');
  await page.getByLabel('First day').fill('2027-08-21');
  await page.getByLabel('Last day').fill('2027-08-22');
  await page.getByLabel('Time zone').selectOption('America/Denver');
  await page.getByRole('button', { name: 'Create event' }).click();
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
  // FR-4.24: the new Draft's status changes from the header.
  await page.getByRole('button', { name: /^Draft \(change the status/ }).click();
  await page.getByRole('button', { name: 'Planned', exact: true }).click();
  await expect(page.getByRole('button', { name: /^Planned \(change the status/ })).toBeVisible();

  // A station open overnight, with required gear (FR-4.4, FR-6.1).
  await page.getByRole('link', { name: /Stations/ }).click();
  await page.getByRole('button', { name: 'Add station' }).click();
  const form = page.getByRole('form', { name: 'Add station' });
  await expect(form.getByLabel('Number')).toHaveValue('00');
  await form.getByLabel('Name').fill('Summit');
  await form.getByRole('switch', { name: /Net Control/ }).click();
  await form.getByLabel('Opens').fill('2027-08-21T18:00');
  await form.getByLabel('Closes').fill('2027-08-22T06:00');
  await form.getByRole('button', { name: 'Add required gear' }).click();
  await form.getByLabel('Category').selectOption('Battery');
  await expectAccessible(page);
  await form.getByRole('button', { name: 'Add station' }).click();
  const stations = page.getByRole('list', { name: 'Stations' });
  await expect(stations).toContainText('Sat 21 Aug 18:00 – Sun 22 Aug 06:00');
  await expect(stations).toContainText('1 × Battery');
  await expect(stations).toContainText('Net Control');

  // Documentation in the rich-text editor (FR-4.7, TR-2.9).
  await page.getByRole('link', { name: /Docs/ }).click();
  await page.getByRole('button', { name: 'Edit documentation' }).click();
  const editor = page.getByRole('textbox', { name: 'Documentation' });
  await editor.click();
  await page.getByRole('button', { name: 'Heading', exact: true }).click();
  // The editor takes focus back after the toolbar button; typing sooner loses keys.
  await expect(editor).toBeFocused();
  await page.keyboard.type('Frequencies');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Primary 146.520 MHz simplex.');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('heading', { name: 'Frequencies' })).toBeVisible();

  // A file, downloaded through the API (TR-7.4).
  await page.getByLabel('Attach a file').setInputFiles({
    name: 'Frequency plan.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from('%PDF-1.4\n%%EOF\n'),
  });
  await expect(page.getByText('Frequency plan.pdf attached.')).toBeVisible();
  const download = page.waitForEvent('download');
  await page.getByRole('link', { name: 'Frequency plan.pdf' }).click();
  expect((await download).suggestedFilename()).toBe('Frequency plan.pdf');
  await expectAccessible(page);
});

test('FR-1.9 FR-4.9 an Event Organizer sees only their event, read-only', async ({ page }) => {
  await signInWithForm(page, SEEDED.organizer);
  await page.getByRole('link', { name: 'Events' }).first().click();
  // FR-19.6: their linked event is on My Events; Event Search shows only it too.
  await expect(page.getByRole('list', { name: 'Upcoming events' })).toContainText('Ridgeline 100K');
  await page.getByRole('link', { name: /Event Search/ }).click();
  const events = page.getByRole('list', { name: 'Events' });
  await expect(events.getByRole('listitem')).toHaveCount(1);
  await events.getByRole('link', { name: 'Ridgeline 100K' }).click();

  // FR-1.11: the Coordinator's contact details are shown.
  await expect(page.getByRole('region', { name: 'Event Coordinators' })).toContainText(
    'coordinator@hamcomms.test',
  );
  await expect(page.getByRole('button', { name: 'Edit details' })).toHaveCount(0);
  await expectAccessible(page);

  await page.getByRole('link', { name: /Stations/ }).click();
  await expect(page.getByRole('heading', { name: 'Station 2: Ridge Top' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Add station' })).toHaveCount(0);

  await page.getByRole('link', { name: /Guidelines/ }).click();
  await expect(page.getByRole('heading', { name: 'Check-in' })).toBeVisible();
  await expectAccessible(page);
});

test('FR-1.6 a Coordinator manages only the event they coordinate', async ({ page }) => {
  await signInWithForm(page, SEEDED.coordinator);
  await page.goto('/events/search');
  const events = page.getByRole('list', { name: 'Events' });
  await expect(events).toContainText('You coordinate');
  await events.getByRole('link', { name: 'Canyon Rim 50' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Canyon Rim 50' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Edit details' })).toHaveCount(0);

  await page.goto('/events/search');
  await events.getByRole('link', { name: 'Ridgeline 100K' }).click();
  await expect(page.getByRole('button', { name: 'Edit details' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Event Organizer logins' })).toContainText(
    'Oakley Organizer',
  );
});

test('FR-4.12 a Coordinator adds a repeater frequency', async ({ page }) => {
  await signInWithForm(page, SEEDED.coordinator);
  await page.goto('/events/search');
  await page
    .getByRole('list', { name: 'Events' })
    .getByRole('link', { name: 'Ridgeline 100K' })
    .click();
  await page.getByRole('link', { name: /Frequencies/ }).click();
  const list = page.getByRole('list', { name: 'Frequencies' });
  await expect(list.getByRole('listitem').first()).toContainText('Course net');

  await page.getByRole('button', { name: 'Add frequency' }).click();
  const form = page.getByRole('form', { name: 'Add a frequency' });
  await form.getByLabel('Priority').selectOption('Backup');
  await form.getByLabel('Name or use (optional)').fill('E2E medical repeater');
  await form.getByRole('radio', { name: 'Repeater' }).check();
  await form.getByLabel('Output frequency (MHz)').fill('444.975');
  await form.getByLabel('Offset (MHz)').fill('+5');
  await form.getByLabel('Tone').selectOption('Tone squelch (transmit and receive)');
  await form.getByLabel('CTCSS (PL) tone, Hz').selectOption('131.8');
  await form.getByLabel('Notes for operators (optional)').fill('Medical traffic only.');
  await expectAccessible(page);
  await form.getByRole('button', { name: 'Add frequency' }).click();

  const added = list.getByRole('listitem').filter({ hasText: 'E2E medical repeater' });
  await expect(added).toContainText('transmit on 449.975');
  await expect(added).toContainText('TSQL 131.8');
  await expectAccessible(page);
});

test('FR-11.2 FR-11.3 a Coordinator fully staffs the sample event from the coverage screen', async ({
  page,
}) => {
  await signInWithForm(page, SEEDED.coordinator);
  await page.goto('/events/search');
  await page
    .getByRole('list', { name: 'Events' })
    .getByRole('link', { name: 'Ridgeline 100K' })
    .click();
  await page.getByRole('link', { name: /Coverage/ }).click();
  await expect(page.getByText(/1 of 6 stations fully staffed/)).toBeVisible();
  await expectAccessible(page);

  // Turn the VFO knob with the mouse wheel until Lookout (open from 11:00) is on the air.
  const knob = page.getByRole('slider', { name: 'Time cursor' });
  const open = page.getByRole('list', { name: 'Stations open at the cursor' });
  await knob.hover();
  for (let i = 0; i < 40 && !(await open.getByRole('button', { name: /04 Lookout/ }).count()); i++)
    await page.mouse.wheel(0, -100);
  await expect(knob).toHaveAttribute('aria-valuetext', /^11:00/);
  await open.getByRole('button', { name: /04 Lookout/ }).click();

  const panel = page.getByRole('region', { name: '04 Lookout' });
  const assign = async (name: string, search?: string) => {
    if (search) await panel.getByLabel('Find an operator').fill(search);
    await panel.getByRole('button', { name: `Assign ${name}` }).click();
    await expect(panel.getByText(new RegExp(`^${name} assigned`))).toBeVisible();
  };
  await assign('Cameron Volunteer');
  await assign('Finley Volunteer');
  await assign('Devon Volunteer');
  await expect(panel.getByText('Fully staffed for all its hours.')).toBeVisible();

  // The rest from the waterfall.
  const waterfall = page.getByRole('list', { name: 'Waterfall: station open windows' });
  const staff = async (station: string, people: [string, string?][]) => {
    await waterfall.getByRole('button', { name: new RegExp(`^${station},`) }).click();
    const p = page.getByRole('region', { name: station });
    for (const [name, search] of people) {
      if (search) await p.getByLabel('Find an operator').fill(search);
      await p.getByRole('button', { name: `Assign ${name}` }).click();
      await expect(p.getByText(new RegExp(`^${name} assigned`))).toBeVisible();
    }
    await expect(p.getByText('Fully staffed for all its hours.')).toBeVisible();
  };
  // Beaver Pond (09:00–18:00, 2 at a time): Emerson can only do the morning, so
  // the afternoon shows as still needed and someone else takes it.
  await waterfall.getByRole('button', { name: /^03 Beaver Pond,/ }).click();
  const beaver = page.getByRole('region', { name: '03 Beaver Pond' });
  await beaver.getByRole('button', { name: 'Assign Harper Volunteer' }).click();
  await expect(beaver.getByText(/^Harper Volunteer assigned/)).toBeVisible();
  await beaver.getByLabel('Until').fill('2027-06-14T13:00');
  await beaver.getByRole('button', { name: 'Assign Emerson Volunteer' }).click();
  await expect(beaver.getByText('Emerson Volunteer assigned, 09:00–13:00.')).toBeVisible();
  // Partly staffed bars mix fills; their labels must stay readable in both themes.
  for (const colorScheme of ['dark', 'light'] as const) {
    await page.emulateMedia({ colorScheme });
    await expectAccessible(page);
  }
  const needed = beaver.getByRole('list', { name: 'Times Beaver Pond still needs operators' });
  await expect(needed.getByRole('button')).toHaveText(['13:00–18:00 · 1 more']);
  // FR-11.2: a fellow member of the Coordinator's club, found by search, without a request.
  await beaver.getByLabel('Find an operator').fill('Ellis');
  await beaver.getByRole('button', { name: 'Assign Ellis Eventadmin' }).click();
  await expect(beaver.getByText('Ellis Eventadmin assigned, 13:00–18:00.')).toBeVisible();
  await expect(beaver.getByText('Fully staffed for all its hours.')).toBeVisible();

  await staff('05 Last Chance', [['Jordan Volunteer'], ['Parker Operator', 'Parker']]);
  await staff('00 Net Control', [['Kendall Volunteer']]);
  await staff('02 Ridge Top', [['Casey Coordinator', 'Casey']]);

  await expect(
    page.getByText(/6 of 6 stations fully staffed · 100% of hours covered/),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Show as table' }).click();
  // Every station is staffed (gear can still be short: the sample volunteers offered none).
  const table = page.getByRole('table', { name: 'Stations, hours and staffing' });
  await expect(table.getByText('Staffed', { exact: true })).toHaveCount(6);
  await expectAccessible(page);
});

test('FR-12.4 FR-12.6 the schedule prints to fit Letter and A4, and downloads as PDF and CSV', async ({
  page,
}) => {
  await signInWithForm(page, SEEDED.coordinator);
  await page.goto('/events/search');
  await page
    .getByRole('list', { name: 'Events' })
    .getByRole('link', { name: 'Ridgeline 100K' })
    .click();
  await page.getByRole('link', { name: /Schedule/ }).click();
  await expect(page.getByRole('region', { name: '00 Net Control' })).toBeVisible();
  await expectAccessible(page);

  // Printable width at 96 px per inch with 12 mm margins (styles/app.css @page).
  const margins = (2 * 12 * 96) / 25.4;
  // TR-8.1: black on white whatever the theme.
  for (const colorScheme of ['dark', 'light'] as const) {
    await page.emulateMedia({ media: 'print', colorScheme });
    const colors = await page.evaluate(() => [
      getComputedStyle(document.body).backgroundColor,
      getComputedStyle(document.querySelector('main h2')!).color,
    ]);
    expect(colors, colorScheme).toEqual(['rgb(255, 255, 255)', 'rgb(0, 0, 0)']);
  }
  await page.emulateMedia({ media: 'print' });
  for (const [format, paperWidth] of [
    ['Letter', 8.5 * 96],
    ['A4', (210 * 96) / 25.4],
  ] as const) {
    await page.setViewportSize({ width: Math.floor(paperWidth - margins), height: 1000 });
    await expect(page.getByRole('navigation', { name: 'Event sections' })).toBeHidden();
    await expect(page.getByRole('button', { name: 'Print' })).toBeHidden();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow, `sideways overflow on ${format}`).toBeLessThanOrEqual(0);
    const file = await page.pdf({ format });
    expect(file.subarray(0, 4).toString()).toBe('%PDF');
  }

  await page.emulateMedia({ media: 'screen' });
  await page.setViewportSize({ width: 1280, height: 900 });
  const [pdf] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download PDF' }).click(),
  ]);
  expect(pdf.suggestedFilename()).toBe('ridgeline-100k-schedule.pdf');
  const [csv] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('link', { name: 'Download CSV' }).click(),
  ]);
  expect(csv.suggestedFilename()).toBe('ridgeline-100k-schedule.csv');
});

test('FR-13 FR-14 after an event is marked complete, an operator files a report and sees it in their history', async ({
  page,
  browser,
}) => {
  // The Coordinator marks the past sample event complete and records who worked.
  await signInWithForm(page, SEEDED.coordinator);
  await page.goto('/events/search');
  await page
    .getByRole('list', { name: 'Events' })
    .getByRole('link', { name: 'Desert Sky 50K' })
    .click();
  await page.getByRole('button', { name: 'Edit details' }).click();
  await page.getByLabel('Status').selectOption('Completed');
  await page.getByRole('button', { name: 'Save details' }).click();
  await expect(page.getByRole('button', { name: /^Completed \(change the status/ })).toBeVisible();
  await page.getByRole('link', { name: /Team/ }).click();
  await page.getByRole('button', { name: 'Mark everyone worked' }).click();
  await expect(page.getByText('3 marked as worked.')).toBeVisible();
  await expectAccessible(page);

  // The operator who worked Dry Wash files a report with an attachment.
  const operator = await (await browser.newContext()).newPage();
  await signInWithForm(operator, SEEDED.operator);
  await operator.goto('/events/search');
  await operator
    .getByRole('list', { name: 'Events' })
    .getByRole('link', { name: 'Desert Sky 50K' })
    .click();
  await operator
    .getByRole('navigation', { name: 'Event sections' })
    .getByRole('link', { name: /Reports/ })
    .click();
  await expect(operator.getByRole('list', { name: 'Reports for this event' })).toContainText(
    '02 Mesa Top',
  );
  await operator.getByRole('link', { name: 'Write a report: 01 Dry Wash' }).click();
  await operator.getByLabel('What went well').fill('Steady contact with net control all morning.');
  await operator
    .getByLabel('Issues encountered')
    .fill('Runners bunched up at 08:30; logging fell behind.');
  await expectAccessible(operator);
  await operator.getByRole('button', { name: 'Submit report' }).click();
  await expect(operator.getByText('Report submitted.')).toBeVisible();
  await operator.getByLabel('Attach a photo, log or document').setInputFiles({
    name: 'dry-wash-log.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('0612 bib 101 through\n0615 bib 117 through\n'),
  });
  await expect(operator.getByRole('link', { name: 'dry-wash-log.txt' })).toBeVisible();

  // Search finds it; history shows the event.
  await operator.goto('/reports');
  await operator.getByLabel('Search the text').fill('logging');
  await operator.getByRole('button', { name: 'Search' }).click();
  await expect(operator.getByRole('list', { name: 'Reports' })).toContainText(
    'Desert Sky 50K: 01 Dry Wash',
  );
  await operator.goto('/home/history');
  const history = operator.getByRole('list', { name: 'Events worked' });
  await expect(history).toContainText('Desert Sky 50K');
  await expect(history).toContainText('01 Dry Wash');
  await expect(history).toContainText('Worked');
  await expectAccessible(operator);
});

test('FR-15 FR-16.3 an Event Administrator archives and unarchives their event, restoring everything, and both appear in the audit log', async ({
  page,
}) => {
  page.on('dialog', (dialog) => void dialog.accept());
  await signInWithForm(page, SEEDED.eventAdmin);
  // A copy of the sample event, so other tests' events are left alone.
  await page.goto('/events/search');
  await page
    .getByRole('list', { name: 'Events' })
    .getByRole('link', { name: 'Ridgeline 100K' })
    .click();
  const name = `E2E Archive ${Date.now()}`;
  await page.getByLabel('New event name').fill(name);
  await page.getByRole('button', { name: 'Copy event' }).click();
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
  await page.getByRole('link', { name: /Stations/ }).click();
  const stations = page.getByRole('list', { name: 'Stations' });
  await expect(stations.locator(':scope > li')).toHaveCount(6);
  await page.getByRole('link', { name: /Frequencies/ }).click();
  const frequencies = page.getByRole('list', { name: 'Frequencies' }).locator(':scope > li');
  await expect(frequencies.first()).toBeVisible();
  const frequencyCount = await frequencies.count();

  // Archive: it leaves the event list and becomes read-only.
  await page.getByRole('link', { name: /Overview/ }).click();
  await page.getByRole('button', { name: 'Archive event' }).click();
  await expect(page).toHaveURL(/\/events\/mine$/);
  await page.getByText(/^Archived \(/).click();
  const archived = page.getByRole('list', { name: 'Archived events' });
  await expect(archived).toContainText(name);
  await expectAccessible(page);
  await page.goto('/events/search');
  await expect(page.getByRole('list', { name: 'Events' })).not.toContainText(name);

  // Open it from My Events and unarchive it.
  await page.goto('/events/mine');
  await page.getByText(/^Archived \(/).click();
  await archived.getByRole('link', { name }).click();
  await expect(page.getByText('This event is read-only.')).toBeVisible();
  await page.getByRole('button', { name: 'Unarchive event' }).click();
  await expect(page.getByText('This event is read-only.')).toHaveCount(0);

  // Everything is back.
  await page.getByRole('link', { name: /Stations/ }).click();
  await expect(stations.locator(':scope > li')).toHaveCount(6);
  await page.getByRole('link', { name: /Frequencies/ }).click();
  await expect(frequencies).toHaveCount(frequencyCount);

  // The audit log, which only Administrators see, has the copy, the archive and the unarchive.
  await signOut(page);
  await signInWithForm(page, SEEDED.admin);
  await page.goto('/admin/audit?entityType=event');
  const log = page.getByRole('table', { name: 'Audit log entries' });
  await expect(log.getByRole('row').filter({ hasText: name })).toHaveCount(3);
  await expect(log.getByRole('row').filter({ hasText: name }).first()).toContainText(
    'Unarchived event',
  );
  await expectAccessible(page);
});

test('FR-1.14 FR-2.9 an operator sets up two-step sign-in, becomes an Event Administrator and creates an event', async ({
  page,
}) => {
  await signInWithForm(page, SEEDED.upgrader);
  await page.goto('/profile/event-admin');
  await expect(page.getByText('Set up two-step sign-in first')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Become an Event Administrator' })).toBeDisabled();

  await page.goto('/profile/security');
  await page.getByRole('button', { name: 'Set up an authenticator app' }).click();
  await page.getByLabel('Your password').fill(SEED_PASSWORD);
  await page.getByRole('button', { name: 'Continue' }).click();
  const secret = await page.locator('p', { hasText: 'Key:' }).locator('span').textContent();
  await page.getByLabel('Code from your app').fill(totpCode(secret!.trim()));
  await page.getByRole('button', { name: 'Turn on' }).click();
  await page.getByRole('button', { name: 'I’ve saved them' }).click();

  // FR-7.17: the upgrade is on the profile's Details.
  await page.getByRole('link', { name: /Details/ }).click();
  await page.getByRole('link', { name: 'Become an Event Administrator' }).click();
  await expect(
    page.getByRole('article', { name: /Event Administrator agreement, version/ }),
  ).toContainText('volunteers');
  await expectAccessible(page);
  await page.getByRole('checkbox', { name: /accept the Event Administrator agreement/ }).check();
  await page.getByRole('button', { name: 'Become an Event Administrator' }).click();
  await expect(page).toHaveURL(/\/events\/mine$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Events' })).toBeVisible();

  const name = `E2E Upgrade ${Date.now()}`;
  await page.getByRole('link', { name: 'New event' }).click();
  await page.getByLabel('Event name').fill(name);
  await page.getByLabel('Kind of event').selectOption('Field day');
  await page.getByRole('button', { name: 'Create event' }).click();
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Delete event' })).toBeVisible();
});

test('FR-4.16 an Event Administrator transfers an event to another, who accepts it', async ({
  page,
  browser,
}) => {
  page.on('dialog', (dialog) => void dialog.accept());
  await signInWithForm(page, SEEDED.eventAdmin);
  await page.goto('/events/search');
  await page
    .getByRole('list', { name: 'Events' })
    .getByRole('link', { name: 'Ridgeline 100K' })
    .click();
  const name = `E2E Transfer ${Date.now()}`;
  await page.getByLabel('New event name').fill(name);
  await page.getByRole('button', { name: 'Copy event' }).click();
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
  await page.getByRole('button', { name: 'Transfer event' }).click();
  const offer = page.getByRole('form', { name: 'Transfer event' });
  await offer.getByLabel('Offer it to').selectOption({ label: 'N2EVB – Rowan Eventadmin' });
  await offer.getByRole('button', { name: 'Send offer' }).click();
  await expect(page.getByText('Offered to Rowan Eventadmin.')).toBeVisible();

  const other = await (await browser.newContext()).newPage();
  await signInWithForm(other, SEEDED.eventAdmin2);
  await other.goto('/events/mine');
  const offers = other.getByRole('list', { name: 'Events offered to you' });
  await expect(offers).toContainText(name);
  await expectAccessible(other);
  await offers.getByRole('button', { name: `Accept ${name}` }).click();
  await expect(other.getByRole('list', { name: 'Upcoming events' })).toContainText(name);
  await other.close();

  // The copy is still a Draft, which only its managers see: the previous owner no longer can.
  await page.reload();
  await expect(page.getByRole('button', { name: 'Edit details' })).toHaveCount(0);
  await expect(page.getByRole('heading', { level: 1, name: 'No signal' })).toBeVisible();
});

test('FR-1.13 an Administrator previews roles with live and sample data, in both themes', async ({
  page,
}) => {
  await signInWithForm(page, SEEDED.admin);
  await openFromProfileMenu(page, 'Administration');
  await page.getByRole('main').getByRole('link', { name: 'Role preview' }).click();
  await page.getByLabel('Role', { exact: true }).selectOption('organizer');
  const event = page.getByLabel('Event');
  const ridgeline = await event
    .locator('option', { hasText: 'Ridgeline 100K' })
    .first()
    .getAttribute('value');
  await event.selectOption(ridgeline!);
  await page.getByRole('button', { name: 'Start preview' }).click();

  const banner = page.getByRole('region', { name: 'Role preview' });
  await expect(banner).toContainText('Event Organizer of Ridgeline 100K · Live data · read-only');
  await expect(page).toHaveURL(/\/events(\/mine|\/search)?$/);
  await expect(page.getByRole('link', { name: 'Ridgeline 100K' }).first()).toBeVisible();
  await expect(page.getByRole('link', { name: 'Canyon Rim 50' })).toHaveCount(0);
  const nav = page.getByRole('navigation', { name: 'Main' });
  await expect(nav.getByText('Administration')).toHaveCount(0);
  for (const theme of ['Light', 'Dark']) {
    await page.getByRole('button', { name: theme, exact: true }).click();
    await expectAccessible(page);
  }

  await banner.getByRole('link', { name: 'Change preview' }).click();
  await page.getByLabel('Role', { exact: true }).selectOption('operator');
  await page.getByLabel('Data').selectOption('sample');
  await page.getByRole('button', { name: 'Switch preview' }).click();
  await expect(banner).toContainText('Operator · Sample data · read-only');
  // The made-up operator from the sample data, assigned to Ridge Top.
  await expect(page.getByRole('button', { name: /^Account menu/ })).toContainText('N3OPB');
  await expect(page.getByText('Ridge Top').first()).toBeVisible();

  await banner.getByRole('button', { name: 'End preview' }).click();
  await expect(banner).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Account menu/ })).toContainText('N0ADM');
  await page.getByRole('button', { name: /^Account menu/ }).click();
  await expect(
    page.getByRole('banner').getByRole('link', { name: 'Administration' }),
  ).toBeVisible();
});

test('an Administrator opens the user guide from Administration, and at the right section from Help', async ({
  page,
  context,
}) => {
  await signInWithForm(page, SEEDED.admin);
  // FR-22.11: Administration opens from the profile menu, as a page of keys.
  await page.getByRole('button', { name: /^Account menu/ }).click();
  await page.getByRole('banner').getByRole('link', { name: 'Administration' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Administration' })).toBeVisible();
  await expectAccessible(page);
  await page.getByRole('main').getByRole('link', { name: 'User guide' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'User guide' })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Contents' })).toBeVisible();
  await expectAccessible(page);

  // Context-sensitive help opens the section for the page, in a new tab.
  await page.goto('/admin/users');
  const opened = context.waitForEvent('page');
  await page.getByRole('banner').getByRole('link', { name: /^Help/ }).click();
  const guide = await opened;
  await expect(guide).toHaveURL(/\/help#users$/);
  await expect(guide.getByRole('heading', { level: 2, name: 'Users' })).toBeFocused();
  await guide.close();
});

test('FR-2.9 TR-5.8 an operator turns on two-step sign-in and signs in with a recovery code', async ({
  page,
}) => {
  await signInWithForm(page, SEEDED.twoStep);
  await page.goto('/profile/security');
  await page.getByRole('button', { name: 'Set up an authenticator app' }).click();
  await page.getByLabel('Your password').fill(SEED_PASSWORD);
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('img', { name: 'QR code for your authenticator app' })).toBeVisible();
  const secret = await page.locator('p', { hasText: 'Key:' }).locator('span').textContent();
  await page.getByLabel('Code from your app').fill(totpCode(secret!.trim()));
  await page.getByRole('button', { name: 'Turn on' }).click();
  const codeList = page.getByRole('list', { name: 'Recovery codes' });
  await expect(codeList).toBeVisible();
  const codes = await codeList.getByRole('listitem').allTextContents();
  expect(codes).toHaveLength(10);
  await expectAccessible(page);
  await page.getByRole('button', { name: 'I’ve saved them' }).click();
  await expect(page.getByText('Two-step sign-in is on.')).toBeVisible();

  await signOut(page);
  await page.goto('/login');
  await page.getByLabel('Email').fill(SEEDED.twoStep);
  await page.getByLabel('Password').fill('radio-check-one-two');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Two-step sign-in' })).toBeVisible();
  await page.getByLabel('Code from your app, or a recovery code').fill(codes[0]!);
  await page.getByRole('button', { name: 'Sign in with code' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Home' })).toBeVisible();

  await page.goto('/profile/security');
  await expect(page.getByText('9 codes left.')).toBeVisible();
  await page.getByRole('button', { name: 'Remove app' }).click();
  await page.getByLabel('Your password').fill('radio-check-one-two');
  await page.getByRole('button', { name: 'Remove authenticator app' }).click();
  await expect(page.getByText('Authenticator app removed.')).toBeVisible();
  await expect(page.getByText(/^Off\./)).toBeVisible();
});

test('FR-2.9 an operator adds a security key and signs in with it', async ({ page }) => {
  // Chromium's virtual authenticator stands in for a YubiKey: it answers the
  // browser's WebAuthn prompts as if someone touched the key.
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('WebAuthn.enable');
  await cdp.send('WebAuthn.addVirtualAuthenticator', {
    options: {
      protocol: 'ctap2',
      transport: 'usb',
      hasResidentKey: false,
      hasUserVerification: false,
      automaticPresenceSimulation: true,
    },
  });

  await signInWithForm(page, SEEDED.keyHolder);
  await page.goto('/profile/security');
  await page.getByLabel('Name for a new key').fill('Blue YubiKey');
  await page.getByLabel('Password to add a key').fill(SEED_PASSWORD);
  await page.getByRole('button', { name: 'Add security key' }).click();
  const codeList = page.getByRole('list', { name: 'Recovery codes' });
  await expect(codeList).toBeVisible();
  await expect(codeList.getByRole('listitem')).toHaveCount(10);
  await page.getByRole('button', { name: 'I’ve saved them' }).click();
  const keys = page.getByRole('list', { name: 'Your security keys' });
  await expect(keys).toContainText('Blue YubiKey');
  await expect(keys).toContainText('not used yet');
  await expectAccessible(page);

  await signOut(page);
  await page.goto('/login');
  await page.getByLabel('Email').fill(SEEDED.keyHolder);
  await page.getByLabel('Password').fill('radio-check-one-two');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Two-step sign-in' })).toBeVisible();
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Use security key' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Home' })).toBeVisible();

  await page.goto('/profile/security');
  await expect(keys).toContainText('last used');
  await page.getByRole('button', { name: 'Remove Blue YubiKey' }).click();
  await page.getByLabel('Your password').fill('radio-check-one-two');
  await page.getByRole('button', { name: 'Remove security key' }).click();
  await expect(page.getByText('Security key “Blue YubiKey” removed.')).toBeVisible();
  await expect(page.getByText(/^Off\./)).toBeVisible();
});

test('FR-7.5 an operator changes their sign-in email with a link sent to the new address', async ({
  page,
  request,
}) => {
  const newEmail = `morgan-${Date.now()}@e2e.hamcomms.test`;
  const sentAt = Date.now() - 1000;
  await signInWithForm(page, SEEDED.emailChanger);
  await page.goto('/profile/security');
  await page.getByRole('button', { name: 'Change email' }).click();
  await page.getByLabel('New email address').fill(newEmail);
  await page.getByLabel('Your password').fill('radio-check-one-two');
  await page.getByRole('button', { name: 'Send confirmation link' }).click();
  await expect(page.getByText(`We sent a link to ${newEmail}`)).toBeVisible();
  await expectAccessible(page);

  const notice = await waitForEmail(
    request,
    SEEDED.emailChanger,
    'Your HamComms sign-in email is being changed',
    sentAt,
  );
  expect(notice).toContain(newEmail);
  const body = await waitForEmail(request, newEmail, 'Confirm your new HamComms sign-in email');
  const link = body.match(/https?:\/\/\S*confirm-email\?token=[\w-]+/)?.[0];
  expect(link).toBeTruthy();
  const { pathname, search } = new URL(link!);
  await page.goto(pathname + search);
  await page.getByRole('button', { name: 'Confirm new email' }).click();
  await expect(page.getByText(`You now sign in with ${newEmail}`)).toBeVisible();
  await expectAccessible(page);

  await page.getByRole('link', { name: 'Back to your profile' }).click();
  await expect(page.getByText(`You sign in with ${newEmail}.`)).toBeVisible();
  await signOut(page);
  await signInWithForm(page, newEmail);
});

test('FR-2.5 an operator who forgot their password resets it by email and signs in', async ({
  page,
  request,
}) => {
  await page.goto('/login');
  await page.getByRole('link', { name: 'Forgot your password?' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Reset password' })).toBeVisible();
  await page.getByLabel('Email').fill(SEEDED.resetter);
  const sentAt = Date.now() - 1000;
  await page.getByRole('button', { name: 'Send reset link' }).click();
  await expect(page.getByText('a reset link is on its way')).toBeVisible();

  const body = await waitForEmail(request, SEEDED.resetter, 'Reset your HamComms password', sentAt);
  const link = body.match(/https?:\/\/\S*reset-password\?token=[\w-]+/)?.[0];
  expect(link).toBeTruthy();
  const { pathname, search } = new URL(link!);
  await page.goto(pathname + search);
  const password = `new-radio-phrase-${Date.now()}`;
  await page.getByLabel('New password', { exact: true }).fill(password);
  await page.getByLabel('Confirm new password').fill(password);
  await page.getByRole('button', { name: 'Save password' }).click();
  await expect(page.getByText('Your password has been changed')).toBeVisible();
  await expectAccessible(page);

  await signInWithForm(page, SEEDED.resetter, password);
  // The link works only once.
  await page.goto(pathname + search);
  await page.getByLabel('New password', { exact: true }).fill(password);
  await page.getByLabel('Confirm new password').fill(password);
  await page.getByRole('button', { name: 'Save password' }).click();
  await expect(page.getByRole('alert')).toContainText('invalid or has expired');
});

test.describe('on a phone', () => {
  const { defaultBrowserType: _, ...pixel } = devices['Pixel 7'];
  test.use(pixel);

  test('FR-9.1 FR-10.1 FR-10.6 an operator finds an event, then requests, changes and withdraws', async ({
    page,
  }) => {
    await signInWithForm(page, SEEDED.requester);
    await page
      .getByRole('navigation', { name: 'Main' })
      .getByRole('link', { name: 'Events' })
      .click();
    await page.getByRole('link', { name: /Calendar/ }).click();
    // Phones start on the list view.
    await expect(page.getByRole('button', { name: 'List' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expectAccessible(page);
    await page.getByRole('link', { name: 'Request to work Ridgeline 100K' }).click();

    const form = page.getByRole('form', { name: 'Request to work' });
    await form
      .getByLabel('Add a station')
      .selectOption({ label: '04 Lookout · Mon 14 Jun 11:00 – 22:00' });
    await form
      .getByLabel('Add a station')
      .selectOption({ label: '02 Ridge Top · Mon 14 Jun 07:00 – 14:00' });
    await form.getByRole('button', { name: 'Move Ridge Top up' }).click();
    await form.getByRole('switch', { name: 'Or any other station where I’m needed' }).click();
    await form.getByRole('button', { name: 'Dual-band handheld' }).click();
    await expectAccessible(page);
    await form.getByRole('button', { name: 'Send request' }).click();

    const mine = page.getByRole('region', { name: 'Your request' });
    await expect(page.getByText('Request sent.')).toBeVisible();
    await expect(mine).toContainText('Then any other station');
    // Station choices in order, with their open hours in event time.
    await expect(mine.getByRole('listitem')).toHaveText([
      /^02 Ridge Top.*07:00 – 14:00$/,
      /^04 Lookout.*11:00 – 22:00$/,
      'Dual-band handheld',
    ]);
    await expectAccessible(page);

    await page.getByRole('button', { name: 'Change request' }).click();
    await page.getByRole('radio', { name: 'Maybe' }).check();
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page.getByText('Request updated.')).toBeVisible();
    await expect(mine).toContainText('Maybe');

    await page.getByRole('button', { name: 'Withdraw' }).click();
    await expect(page.getByText('Request withdrawn.')).toBeVisible();

    await page
      .getByRole('navigation', { name: 'Main' })
      .getByRole('link', { name: 'Home' })
      .click();
    const requests = page.getByRole('list', { name: 'My requests' });
    await expect(
      requests.getByRole('listitem').filter({ hasText: 'Ridgeline 100K' }),
    ).toContainText('Withdrawn');
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });

  test('FR-11.5 FR-10.3 an assigned operator sees their assignment and team', async ({ page }) => {
    await signInWithForm(page, SEEDED.assigned);
    const panel = page.getByRole('region', { name: 'Assignment: Ridgeline 100K' });
    await expect(panel.getByRole('heading', { name: '02 · Ridge Top' })).toBeVisible();
    await expect(panel).toContainText('07:00–14:00');
    await page.getByRole('checkbox', { name: /VHF\/UHF mobile radio/ }).check();
    await expectAccessible(page);

    await page.getByRole('link', { name: /My team/ }).click();
    const team = page.getByRole('list', { name: 'Team at Ridge Top' });
    await expect(team).toContainText('Quinn Operator');
    await expect(page.getByRole('list', { name: 'Team at Net Control' })).toContainText(
      'Avery Volunteer',
    );
    await expectAccessible(page);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });
});

test('FR-4.18 FR-4.20 an Invite only event is seen only by the operators invited to it', async ({
  page,
  browser,
}) => {
  // The seeded Coastal Comms Exercise is Invite only; Parker (operator1) is invited.
  await signInWithForm(page, SEEDED.requester);
  await page.goto('/events/search');
  await expect(page.getByRole('list', { name: 'Events' })).not.toContainText(
    'Coastal Comms Exercise',
  );

  const invited = await (await browser.newContext()).newPage();
  await signInWithForm(invited, SEEDED.operator);
  await invited.goto('/events/search');
  const card = invited
    .getByRole('list', { name: 'Events' })
    .getByRole('listitem')
    .filter({ hasText: 'Coastal Comms Exercise' });
  await expect(card).toContainText('Invited');
  await card.getByRole('link', { name: 'Coastal Comms Exercise' }).click();
  await expect(invited.getByRole('region', { name: 'Your invitation' })).toBeVisible();
  await expectAccessible(invited);
  await invited.close();

  // The Event Administrator sees the invitation list and invites Riley (operator3) by callsign.
  const owner = await (await browser.newContext()).newPage();
  await signInWithForm(owner, SEEDED.eventAdmin);
  await owner.goto('/events/mine');
  await owner.getByRole('link', { name: 'Coastal Comms Exercise' }).click();
  await owner
    .getByRole('navigation', { name: 'Event sections' })
    .getByRole('link', { name: /Invitations/ })
    .click();
  await expect(owner.getByRole('table', { name: /Invitations to work/ })).toContainText('N2OPA');
  await owner.getByLabel('Callsigns or email addresses').fill('N4OPC');
  await owner.getByRole('button', { name: 'Send invitations' }).click();
  await expect(owner.getByText(/Invited 1 member/)).toBeVisible();
  await expectAccessible(owner);
  await owner.close();

  await page.reload();
  await expect(page.getByRole('list', { name: 'Events' })).toContainText('Coastal Comms Exercise');
});

test('FR-17.5 FR-17.11 a group-only event: members see it, and joining the club shows it', async ({
  page,
  browser,
}) => {
  // Club Field Day is limited to the Ridgeline Amateur Radio Club; Riley (operator3) isn't a member.
  await signInWithForm(page, SEEDED.requester);
  await page.goto('/events/search');
  await expect(page.getByRole('list', { name: 'Events' })).not.toContainText('Club Field Day');
  await page.goto('/groups/find');
  await page
    .getByRole('list', { name: 'All groups' })
    .getByRole('link', { name: 'Ridgeline Amateur Radio Club' })
    .click();
  await expect(page.getByText('Verified club').first()).toBeVisible();
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Ask to join' }).click();
  await expect(page.getByText('You asked to join')).toBeVisible();

  // The club's Group Manager approves the request.
  const manager = await (await browser.newContext()).newPage();
  await signInWithForm(manager, SEEDED.eventAdmin);
  await manager.goto('/groups/mine');
  await manager
    .getByRole('list', { name: 'Your groups' })
    .getByRole('link', { name: 'Ridgeline Amateur Radio Club' })
    .click();
  await manager.getByRole('button', { name: 'Approve Riley Operator' }).click();
  await expect(manager.getByRole('button', { name: 'Approve Riley Operator' })).toHaveCount(0);
  await expectAccessible(manager);
  await manager.close();

  await page.goto('/events/search');
  await expect(page.getByRole('list', { name: 'Events' })).toContainText('Club Field Day');
});

test('FR-17.17 an Administrator verifies a club with its representative and approves it', async ({
  page,
}) => {
  await signInWithForm(page, SEEDED.admin);
  await page.goto('/admin/clubs');
  await page.getByRole('link', { name: 'Canyon Valley ARC' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Canyon Valley ARC' })).toBeVisible();
  await expectAccessible(page);
  const approve = page.getByRole('form', { name: 'Approve' });
  await approve.getByLabel('How you confirmed it with the club').fill('Phoned the club secretary');
  await approve
    .getByLabel('Where the contact details came from, and notes')
    .fill('Number listed on the club website.');
  await approve.getByRole('button', { name: 'Approve' }).click();
  await expect(page.getByText('Approved; the applicant has been emailed.')).toBeVisible();
  await page.getByRole('link', { name: 'Canyon Valley ARC' }).first().click();
  await expect(page.getByText('Verified club').first()).toBeVisible();
});

test('FR-11.8 FR-11.9 a club’s Group Manager sees its helpers who aren’t on HamComms', async ({
  page,
}) => {
  await signInWithForm(page, SEEDED.eventAdmin);
  await page.goto('/groups/mine');
  await page
    .getByRole('list', { name: 'Your groups' })
    .getByRole('link', { name: 'Ridgeline Amateur Radio Club' })
    .click();
  const panel = page.getByRole('region', { name: 'Helpers not on HamComms' });
  const helpers = panel.getByRole('list', { name: /Helpers of/ });
  await expect(helpers).toContainText('Jordan Helper');
  await expect(helpers).toContainText('Brings: Deep-cycle battery');
  await expect(panel.getByRole('button', { name: 'Add a helper' })).toBeVisible();
  await panel.getByRole('button', { name: /^History/ }).click();
  await expect(panel.getByText('No events yet.')).toBeVisible();
  await expectAccessible(page);
});
