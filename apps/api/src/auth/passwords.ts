import { createHash } from 'node:crypto';
import { hash, verify } from '@node-rs/argon2';
import type { FastifyBaseLogger } from 'fastify';
import { randomToken } from './tokens.ts';

/**
 * Argon2id with the library defaults (19 MiB memory, 2 iterations,
 * 1 lane), which match OWASP's recommended parameters (TR-5.4).
 */
export function hashPassword(password: string): Promise<string> {
  return hash(password);
}

export async function verifyPassword(passwordHash: string, password: string): Promise<boolean> {
  try {
    return await verify(passwordHash, password);
  } catch {
    return false;
  }
}

let dummyHash: Promise<string> | undefined;

/**
 * Runs a password check that always fails. Used when no account matches, so a
 * login attempt takes the same time whether or not the email exists.
 */
export async function verifyAgainstDummy(password: string): Promise<void> {
  dummyHash ??= hashPassword(randomToken());
  await verifyPassword(await dummyHash, password);
}

/** Returns true if the password is known to be breached, false if not, null if it couldn't check. */
export type BreachCheck = (password: string) => Promise<boolean | null>;

export const noBreachCheck: BreachCheck = async () => false;

/**
 * Have I Been Pwned "Pwned Passwords" range check (TR-5.5). Only the first five
 * characters of the password's SHA-1 hash leave the server (k-anonymity). If the
 * service can't be reached, the check is skipped rather than blocking the user.
 */
export function createHibpBreachCheck(log: Pick<FastifyBaseLogger, 'warn'>): BreachCheck {
  return async (password) => {
    const digest = createHash('sha1').update(password).digest('hex').toUpperCase();
    const prefix = digest.slice(0, 5);
    const suffix = digest.slice(5);
    try {
      const res = await fetch(`https://api.pwnedpasswords.com/range/${prefix}`, {
        headers: { 'add-padding': 'true', 'user-agent': 'HamComms' },
        signal: AbortSignal.timeout(3000),
      });
      if (!res.ok) {
        log.warn({ status: res.status }, 'Breached-password check unavailable');
        return null;
      }
      const body = await res.text();
      return body.split('\n').some((line) => {
        const [hashSuffix, count] = line.trim().split(':');
        return hashSuffix === suffix && Number(count) > 0;
      });
    } catch (err) {
      log.warn({ err }, 'Breached-password check failed');
      return null;
    }
  };
}

interface PasswordContext {
  email?: string | null | undefined;
  fullName?: string | null | undefined;
  callsign?: string | null | undefined;
}

/**
 * Checks a new password beyond the length rules (TR-5.5): no personal details,
 * no single repeated character, and not found in known data breaches.
 * Returns a message to show the user, or null if the password is acceptable.
 */
export async function passwordProblem(
  password: string,
  context: PasswordContext,
  breachCheck: BreachCheck,
): Promise<string | null> {
  const lower = password.toLowerCase();
  const personal = [
    context.email?.split('@')[0],
    context.callsign,
    ...(context.fullName?.split(/\s+/) ?? []),
  ]
    .filter((part): part is string => !!part && part.length >= 3)
    .map((part) => part.toLowerCase());

  if (personal.some((part) => lower.includes(part))) {
    return "Don't include your name, email address or callsign in your password.";
  }
  if (/^(.)\1+$/.test(password)) return "Don't repeat a single character.";
  if (lower.includes('hamcomms')) return "Don't include the app's name in your password.";
  if (await breachCheck(password)) {
    return 'This password has appeared in a known data breach. Choose a different one.';
  }
  return null;
}
