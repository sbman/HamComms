import { createHmac } from 'node:crypto';
import { mkdirSync, openSync, closeSync } from 'node:fs';
import path from 'node:path';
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

/** True under `pnpm test:e2e:prod`, where development-only features don't exist. */
export const PRODUCTION_BUILD = process.env.E2E_TARGET === 'production';

// Matches the development seed (apps/api/src/scripts/seed.ts).
export const SEED_PASSWORD = 'radio-check-one-two';
export const SEEDED = {
  /** An Administrator, with two-step sign-in (seeded recovery codes). */
  admin: 'admin@hamcomms.test',
  /** The Event Administrator who owns Ridgeline 100K and Desert Sky 50K (two-step sign-in). */
  eventAdmin: 'eventadmin1@hamcomms.test',
  /** Owns Canyon Rim 50 (two-step sign-in). */
  eventAdmin2: 'eventadmin2@hamcomms.test',
  /** Used only by the Event Administrator upgrade journey. */
  upgrader: 'operator9@hamcomms.test',
  coordinator: 'coordinator@hamcomms.test',
  organizer: 'organizer@hamcomms.test',
  operator: 'operator1@hamcomms.test',
  /** Has no request for the sample event; used by the request journey. */
  requester: 'operator3@hamcomms.test',
  /** Assigned to Ridge Top in the sample event. */
  assigned: 'operator2@hamcomms.test',
  /** Used only by the two-step sign-in journey. */
  twoStep: 'operator12@hamcomms.test',
  /** Used only by the password reset journey. */
  resetter: 'operator11@hamcomms.test',
  /** Used only by the security key journey. */
  keyHolder: 'operator10@hamcomms.test',
  /** Used only by the email change journey; its new address is on the e2e domain the seed cleans. */
  emailChanger: 'operator13@hamcomms.test',
};

/** The current 6-digit TOTP code for a base32 secret (RFC 6238), as an authenticator app shows. */
export function totpCode(secret: string, at = Date.now()): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = '';
  for (const char of secret.replace(/=+$/, '')) {
    bits += alphabet.indexOf(char).toString(2).padStart(5, '0');
  }
  const key = Buffer.from(bits.match(/.{8}/g)!.map((b) => parseInt(b, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(at / 30_000)));
  const hmac = createHmac('sha1', key).update(counter).digest();
  const offset = hmac[hmac.length - 1]! & 0xf;
  const value = (hmac.readUInt32BE(offset) & 0x7fffffff) % 1_000_000;
  return String(value).padStart(6, '0');
}

/** Folder for recovery-code claims; global setup empties it when it re-seeds. */
export const CLAIMS_DIR = path.resolve(import.meta.dirname, '../test-results/.recovery-codes');

/**
 * A seeded recovery code no other test has used this run. The seed gives the
 * accounts whose roles need two-step sign-in 40 codes each (`admin-code-01`,
 * …); tests run in parallel, so each code is claimed by creating a file.
 */
function claimRecoveryCode(email: string): string {
  const name = email.split('@')[0]!;
  mkdirSync(CLAIMS_DIR, { recursive: true });
  for (let i = 1; i <= 40; i++) {
    const code = `${name}-code-${String(i).padStart(2, '0')}`;
    try {
      closeSync(openSync(path.join(CLAIMS_DIR, code), 'wx'));
      return code;
    } catch {
      // Taken by another test; try the next.
    }
  }
  throw new Error(`No recovery codes left for ${email}; re-run pnpm db:seed.`);
}

/** Seeded accounts with two-step sign-in (FR-2.9): their roles require it. */
const SEEDED_TWO_STEP = new Set([SEEDED.admin, SEEDED.eventAdmin, SEEDED.eventAdmin2]);

export async function signInWithForm(page: Page, email: string, password = SEED_PASSWORD) {
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  if (SEEDED_TWO_STEP.has(email)) {
    await expect(page.getByRole('heading', { level: 1, name: 'Two-step sign-in' })).toBeVisible();
    await page.getByLabel('Code from your app, or a recovery code').fill(claimRecoveryCode(email));
    await page.getByRole('button', { name: 'Sign in with code' }).click();
  }
  await expect(page.getByRole('heading', { level: 1, name: 'Home' })).toBeVisible();
}

/** Signs out through the profile menu in the top bar. */
export async function signOut(page: Page) {
  const topBar = page.getByRole('banner');
  await topBar.getByRole('button', { name: /^Account menu/ }).click();
  await topBar.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Sign in' })).toBeVisible();
}

const MAILPIT = 'http://127.0.0.1:8025';

/** Waits for an email to arrive in Mailpit and returns its plain-text body. */
export async function waitForEmail(
  request: APIRequestContext,
  to: string,
  /** Only an email whose subject contains this, when other emails go to the same address. */
  subject?: string,
  /** Only an email that arrived after this time (ms), not one left by an earlier run. */
  since = 0,
): Promise<string> {
  // Up to 20 s: other tests may have queued many emails ahead of this one.
  for (let attempt = 0; attempt < 80; attempt++) {
    const search = await request.get(`${MAILPIT}/api/v1/search`, {
      params: { query: `to:"${to}"${subject ? ` subject:"${subject}"` : ''}` },
    });
    const { messages } = (await search.json()) as { messages: { ID: string; Created: string }[] };
    const first = messages.find((m) => Date.parse(m.Created) >= since);
    if (first) {
      const message = await request.get(`${MAILPIT}/api/v1/message/${first.ID}`);
      return ((await message.json()) as { Text: string }).Text;
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`No email to ${to} arrived in Mailpit.`);
}

/** FR-22.11: opens Administration (or Manage) from the top bar's profile menu. */
export async function openFromProfileMenu(page: Page, entry: 'Administration' | 'Manage') {
  await page.getByRole('button', { name: /^Account menu/ }).click();
  await page.getByRole('banner').getByRole('link', { name: entry }).click();
  await expect(page.getByRole('heading', { level: 1, name: entry })).toBeVisible();
}
