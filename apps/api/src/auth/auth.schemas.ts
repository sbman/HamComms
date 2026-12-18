import { PREVIEW_DATA, PREVIEW_ROLES } from '@hamcomms/shared';
import { z } from 'zod';

/** Response shape for the signed-in user (matches SessionUser in @hamcomms/shared). */
export const sessionUserSchema = z.object({
  id: z.string(),
  email: z.string(),
  fullName: z.string(),
  callsign: z.string().nullable(),
  kind: z.enum(['operator', 'organizer']),
  isAdmin: z.boolean(),
  isEventAdmin: z.boolean(),
  ownedEventIds: z.array(z.string()),
  coordinatorEventIds: z.array(z.string()),
  organizerEventIds: z.array(z.string()),
  contactSharing: z.boolean(),
  themePreference: z.enum(['system', 'dark', 'light']),
  preview: z
    .object({
      role: z.enum(PREVIEW_ROLES),
      data: z.enum(PREVIEW_DATA),
      eventId: z.string().nullable(),
      eventName: z.string().nullable(),
      administrator: z.object({ fullName: z.string(), callsign: z.string().nullable() }),
    })
    .optional(),
  mfaSetupNeeded: z.boolean().optional(),
  agreementNeeded: z.boolean().optional(),
  termsNeeded: z.boolean().optional(),
});

export const sessionResponseSchema = z.object({ user: sessionUserSchema.nullable() });

/** Sign-in either succeeds or asks for the second step (FR-2.9) with a short-lived challenge. */
export const loginResponseSchema = sessionResponseSchema.extend({
  mfaChallenge: z.string().optional(),
  /** The second-step methods this account can use; recovery codes always work. */
  mfaMethods: z.object({ totp: z.boolean(), securityKey: z.boolean() }).optional(),
});

export const okSchema = z.object({ ok: z.literal(true) });
