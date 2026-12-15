import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type PublicKeyCredentialCreationOptionsJSON,
  type PublicKeyCredentialRequestOptionsJSON,
  type RegistrationResponseJSON,
} from '@simplewebauthn/server';
import { isoBase64URL } from '@simplewebauthn/server/helpers';
import { z } from 'zod';
import type { SecurityKey, User } from '../db/schema/index.ts';

/**
 * Security keys (FR-2.9, TR-5.8) with WebAuthn, through SimpleWebAuthn. A key
 * is a second step after the password, so it needs only a touch: no PIN or
 * fingerprint (user verification) and no passkey stored on the key.
 */

/** How long the browser waits for a touch, and how long a challenge lasts. */
export const WEBAUTHN_TIMEOUT_MS = 2 * 60_000;
export const WEBAUTHN_CHALLENGE_MS = 5 * 60_000;

/** This site as WebAuthn sees it: the host name and origin of APP_URL. */
export interface RelyingParty {
  id: string;
  origin: string;
  name: string;
}

export function relyingParty(appUrl: string, name: string): RelyingParty {
  const url = new URL(appUrl);
  return { id: url.hostname, origin: url.origin, name };
}

/** The browser's answer, checked loosely here; the library checks every part. */
export const webauthnResponseSchema = z.looseObject({
  id: z.string().min(1).max(2000),
  rawId: z.string().min(1).max(2000),
  type: z.literal('public-key'),
  response: z.looseObject({ clientDataJSON: z.string().max(20_000) }),
  clientExtensionResults: z.looseObject({}),
});

/** How the browser can reach the key (USB, NFC…), when the key said. */
const transportsOf = (key: SecurityKey) =>
  key.transports?.length ? { transports: key.transports } : {};

export function registrationOptions(
  rp: RelyingParty,
  user: Pick<User, 'id' | 'email' | 'fullName'>,
  existing: SecurityKey[],
): Promise<PublicKeyCredentialCreationOptionsJSON> {
  return generateRegistrationOptions({
    rpName: rp.name,
    rpID: rp.id,
    userName: user.email,
    userDisplayName: user.fullName,
    // Stable per person, so a key re-registered for the same account replaces itself.
    userID: new TextEncoder().encode(user.id),
    attestationType: 'none',
    excludeCredentials: existing.map((k) => ({ id: k.credentialId, ...transportsOf(k) })),
    authenticatorSelection: { residentKey: 'discouraged', userVerification: 'discouraged' },
    timeout: WEBAUTHN_TIMEOUT_MS,
  });
}

export interface NewKey {
  credentialId: string;
  publicKey: string;
  counter: number;
  transports: string[] | null;
}

/** Checks a new key's registration; null when it doesn't verify. */
export async function verifyNewKey(
  rp: RelyingParty,
  response: unknown,
  expectedChallenge: string,
): Promise<NewKey | null> {
  try {
    const { verified, registrationInfo } = await verifyRegistrationResponse({
      response: response as RegistrationResponseJSON,
      expectedChallenge,
      expectedOrigin: rp.origin,
      expectedRPID: rp.id,
      requireUserVerification: false,
    });
    if (!verified) return null;
    const { credential } = registrationInfo;
    return {
      credentialId: credential.id,
      publicKey: isoBase64URL.fromBuffer(credential.publicKey),
      counter: credential.counter,
      transports: credential.transports?.length ? credential.transports : null,
    };
  } catch {
    return null;
  }
}

export function authenticationOptions(
  rp: RelyingParty,
  keys: SecurityKey[],
): Promise<PublicKeyCredentialRequestOptionsJSON> {
  return generateAuthenticationOptions({
    rpID: rp.id,
    allowCredentials: keys.map((k) => ({ id: k.credentialId, ...transportsOf(k) })),
    userVerification: 'discouraged',
    timeout: WEBAUTHN_TIMEOUT_MS,
  });
}

/** The credential id a sign-in answer claims to come from. */
export const credentialIdOf = (response: unknown) =>
  typeof response === 'object' && response !== null && 'id' in response
    ? String((response as { id: unknown }).id)
    : '';

/**
 * Checks a key's signature on the challenge; returns the key's new counter,
 * or null. The library refuses a counter that didn't go up (a cloned key).
 */
export async function verifyKeyUse(
  rp: RelyingParty,
  response: unknown,
  expectedChallenge: string,
  key: SecurityKey,
): Promise<number | null> {
  try {
    const { verified, authenticationInfo } = await verifyAuthenticationResponse({
      response: response as AuthenticationResponseJSON,
      expectedChallenge,
      expectedOrigin: rp.origin,
      expectedRPID: rp.id,
      requireUserVerification: false,
      credential: {
        id: key.credentialId,
        publicKey: isoBase64URL.toBuffer(key.publicKey),
        counter: key.counter,
        ...transportsOf(key),
      },
    });
    return verified ? authenticationInfo.newCounter : null;
  } catch {
    return null;
  }
}
