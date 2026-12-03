import AxeBuilder from '@axe-core/playwright';
import { expect, type APIRequestContext, type Page } from '@playwright/test';

/** WCAG 2.2 AA checks, including color contrast, in a real browser (NFR-1.3, TR-9.2). */
export async function expectAccessible(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  const serious = results.violations
    .filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .map((v) => `${v.id}: ${v.help} (${v.nodes.map((n) => n.target.join(' ')).join(', ')})`);
  expect(serious).toEqual([]);
}

// Matches the development seed (apps/api/src/scripts/seed.ts).
export const SEED_PASSWORD = 'radio-check-one-two';
export const SEEDED = {
  admin: 'admin@raceorg.test',
  coordinator: 'coordinator@raceorg.test',
  organizer: 'organizer@raceorg.test',
  operator: 'operator1@raceorg.test',
  /** Has no request for the sample race; used by the request journey. */
  requester: 'operator3@raceorg.test',
  /** Assigned to Ridge Top in the sample race. */
  assigned: 'operator2@raceorg.test',
};

export async function signInWithForm(page: Page, email: string, password = SEED_PASSWORD) {
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Mine' })).toBeVisible();
}

const MAILPIT = 'http://127.0.0.1:8025';

/** Waits for an email to arrive in Mailpit and returns its plain-text body. */
export async function waitForEmail(request: APIRequestContext, to: string): Promise<string> {
  // Up to 20 s: other tests may have queued many emails ahead of this one.
  for (let attempt = 0; attempt < 80; attempt++) {
    const search = await request.get(`${MAILPIT}/api/v1/search`, {
      params: { query: `to:"${to}"` },
    });
    const { messages } = (await search.json()) as { messages: { ID: string }[] };
    const first = messages[0];
    if (first) {
      const message = await request.get(`${MAILPIT}/api/v1/message/${first.ID}`);
      return ((await message.json()) as { Text: string }).Text;
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`No email to ${to} arrived in Mailpit.`);
}
