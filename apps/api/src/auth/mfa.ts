import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { Secret, TOTP } from 'otpauth';
import QRCode from 'qrcode';
import { hashToken } from './tokens.ts';

/**
 * Two-step sign-in with an authenticator app (FR-2.9, TR-5.8): TOTP per
 * RFC 6238 (6 digits, 30 seconds, SHA-1, which every authenticator app
 * supports), plus one-time recovery codes.
 */

const PERIOD = 30;
export const RECOVERY_CODE_COUNT = 10;

const totp = (secret: string, label = 'HamComms', issuer = 'HamComms') =>
  new TOTP({
    issuer,
    label,
    algorithm: 'SHA1',
    digits: 6,
    period: PERIOD,
    secret: Secret.fromBase32(secret),
  });

export const newTotpSecret = () => new Secret({ size: 20 }).base32;

/** The link authenticator apps read from the QR code. */
export const otpauthUrl = (secret: string, account: string, issuer: string) =>
  totp(secret, account, issuer).toString();

/**
 * The time step a code is valid for (allowing one step of clock drift either
 * way), or null. Callers reject steps at or before the last one accepted, so
 * a code can't be used twice.
 */
export function totpStep(secret: string, code: string): number | null {
  const token = code.replace(/\s/g, '');
  if (!/^\d{6}$/.test(token)) return null;
  const delta = totp(secret).validate({ token, window: 1 });
  return delta === null ? null : Math.floor(Date.now() / 1000 / PERIOD) + delta;
}

/** The QR code as an SVG path, so the browser can draw it without images or scripts. */
export function qrCodePath(text: string): { size: number; path: string } {
  const { modules } = QRCode.create(text, { errorCorrectionLevel: 'M' });
  const quiet = 4;
  let path = '';
  for (let y = 0; y < modules.size; y++) {
    for (let x = 0; x < modules.size; x++) {
      if (modules.get(y, x)) path += `M${x + quiet} ${y + quiet}h1v1h-1z`;
    }
  }
  return { size: modules.size + quiet * 2, path };
}

const CODE_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';

/** Ten codes like `k7m2p-x9q4t`, shown once; only their hashes are stored. */
export function newRecoveryCodes(): string[] {
  return Array.from({ length: RECOVERY_CODE_COUNT }, () => {
    const chars = [...randomBytes(10)].map((b) => CODE_ALPHABET[b % CODE_ALPHABET.length]);
    return `${chars.slice(0, 5).join('')}-${chars.slice(5).join('')}`;
  });
}

/** Recovery codes are compared without case, spaces or dashes. */
export const hashRecoveryCode = (code: string) =>
  hashToken(code.toLowerCase().replace(/[\s-]/g, ''));

/** Looks like a recovery code rather than a 6-digit authenticator code. */
export const isRecoveryCode = (code: string) => /[a-z]/i.test(code);

const PREFIX = 'v1:';

/** Encrypts a TOTP secret with AES-256-GCM when a key is configured. */
export function sealSecret(secret: string, key: string | undefined): string {
  if (!key) return secret;
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', Buffer.from(key, 'base64'), iv);
  const data = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()]);
  return PREFIX + [iv, cipher.getAuthTag(), data].map((b) => b.toString('base64url')).join('.');
}

export function openSecret(stored: string, key: string | undefined): string {
  if (!stored.startsWith(PREFIX)) return stored;
  if (!key) throw new Error('MFA_SECRET_KEY is needed to read two-step sign-in secrets.');
  const [iv, tag, data] = stored
    .slice(PREFIX.length)
    .split('.')
    .map((part) => Buffer.from(part, 'base64url'));
  const decipher = createDecipheriv('aes-256-gcm', Buffer.from(key, 'base64'), iv!);
  decipher.setAuthTag(tag!);
  return Buffer.concat([decipher.update(data!), decipher.final()]).toString('utf8');
}
