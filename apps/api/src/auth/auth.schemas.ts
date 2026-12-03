import { z } from 'zod';

/** Response shape for the signed-in user (matches SessionUser in @raceorg/shared). */
export const sessionUserSchema = z.object({
  id: z.string(),
  email: z.string(),
  fullName: z.string(),
  callsign: z.string().nullable(),
  kind: z.enum(['operator', 'organizer']),
  isAdmin: z.boolean(),
  coordinatorRaceIds: z.array(z.string()),
  organizerRaceIds: z.array(z.string()),
  contactSharing: z.boolean(),
  themePreference: z.enum(['system', 'dark', 'light']),
});

export const sessionResponseSchema = z.object({ user: sessionUserSchema.nullable() });

export const okSchema = z.object({ ok: z.literal(true) });
