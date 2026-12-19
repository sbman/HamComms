import type { adminProfileUpdateSchema, Profile } from '@hamcomms/shared';
import { and, eq, ne, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { Database } from '../../db/client.ts';
import { users, type User } from '../../db/schema/index.ts';
import { AppError } from '../../lib/errors.ts';
import { getSettings } from '../settings/settings.repository.ts';

export const profileSchema = z.object({
  id: z.string(),
  email: z.string(),
  kind: z.enum(['operator', 'organizer']),
  fullName: z.string(),
  callsign: z.string().nullable(),
  mobilePhone: z.string().nullable(),
  secondaryPhone: z.string().nullable(),
  mailingAddress: z.string().nullable(),
  tshirtSize: z.string().nullable(),
  licenseClass: z.string().nullable(),
  emergencyContactName: z.string().nullable(),
  emergencyContactPhone: z.string().nullable(),
  contactSharing: z.boolean(),
  groupContactSharing: z.boolean(),
  themePreference: z.enum(['system', 'dark', 'light']),
  /** FR-7.15: earlier callsigns, newest first. */
  previousCallsigns: z.array(z.string()),
  /** FR-7.11: the member's own home location, never its point. */
  homeLocation: z
    .object({
      label: z.string(),
      countryCode: z.string().nullable(),
      regionName: z.string().nullable(),
      county: z.string().nullable(),
    })
    .nullable(),
  distanceUnit: z.enum(['mi', 'km']).nullable(),
  operatorSearchOptIn: z.boolean(),
});

/** TR-4.13: about 1 km. */
export const roundCoordinate = (value: number) => Math.round(value * 100) / 100;

export function toProfile(user: User, previous: string[] = []): Profile {
  return {
    previousCallsigns: previous,
    id: user.id,
    email: user.email,
    kind: user.kind,
    fullName: user.fullName,
    callsign: user.callsign,
    mobilePhone: user.mobilePhone,
    secondaryPhone: user.secondaryPhone,
    mailingAddress: user.mailingAddress,
    tshirtSize: user.tshirtSize,
    licenseClass: user.licenseClass,
    emergencyContactName: user.emergencyContactName,
    emergencyContactPhone: user.emergencyContactPhone,
    contactSharing: user.contactSharing,
    groupContactSharing: user.groupContactSharing,
    themePreference: user.themePreference,
    homeLocation: user.homeLabel
      ? {
          label: user.homeLabel,
          countryCode: user.homeCountryCode,
          regionName: user.homeRegionName,
          county: user.homeCounty,
        }
      : null,
    distanceUnit: user.distanceUnit,
    operatorSearchOptIn: user.operatorSearchOptIn,
  };
}

/** Fields only operators have; Event Organizers have no operator profile (FR-1.8). */
// FR-7.19: Event Organizers may keep a callsign too, so it isn't listed here.
const OPERATOR_ONLY = [
  'secondaryPhone',
  'mailingAddress',
  'tshirtSize',
  'licenseClass',
  'emergencyContactName',
  'emergencyContactPhone',
  'contactSharing',
  'groupContactSharing',
  'homeLocation',
  'operatorSearchOptIn',
] as const;

type ProfileChanges = z.output<typeof adminProfileUpdateSchema>;

const fieldError = (status: number, code: string, field: string, message: string) =>
  new AppError(status, code, message, { [field]: message });

/** Applies profile changes, checking T-shirt size, callsign and email rules (FR-7.1–7.3). */
export async function updateProfile(
  db: Database,
  user: User,
  changes: ProfileChanges,
): Promise<User> {
  const updates: Partial<typeof users.$inferInsert> = {};
  for (const [key, value] of Object.entries(changes) as [keyof ProfileChanges, unknown][]) {
    if (value === undefined) continue;
    if (user.kind === 'organizer' && (OPERATOR_ONLY as readonly string[]).includes(key)) continue;
    if (key === 'homeLocation') continue;
    (updates as Record<string, unknown>)[key] = value;
  }
  // FR-7.11, TR-4.13: stored rounded to about 1 km; null removes it.
  if (changes.homeLocation !== undefined && user.kind === 'operator') {
    const home = changes.homeLocation;
    Object.assign(updates, {
      homeLabel: home?.label ?? null,
      homeLatitude: home ? roundCoordinate(home.latitude) : null,
      homeLongitude: home ? roundCoordinate(home.longitude) : null,
      homeCountryCode: home?.countryCode ?? null,
      homeRegionName: home?.regionName ?? null,
      homeCounty: home?.county ?? null,
    });
  }

  // FR-7.3: sizes come from the organization's list.
  if (updates.tshirtSize) {
    const { tshirtSizes } = await getSettings(db);
    if (!tshirtSizes.includes(updates.tshirtSize)) {
      throw fieldError(400, 'VALIDATION_ERROR', 'tshirtSize', 'Choose a size from the list.');
    }
  }

  // FR-7.19: only an Event Organizer's callsign may be removed.
  if ((updates.callsign as string | null | undefined) === '') {
    if (user.kind === 'operator')
      throw fieldError(400, 'VALIDATION_ERROR', 'callsign', 'Enter your callsign.');
    updates.callsign = null;
  }

  // FR-7.2: callsigns are unique.
  if (updates.callsign && updates.callsign !== user.callsign) {
    const [taken] = await db
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.callsign, updates.callsign), ne(users.id, user.id)));
    if (taken) {
      throw fieldError(
        409,
        'CALLSIGN_TAKEN',
        'callsign',
        'That callsign is already registered to another account.',
      );
    }
  }

  if (updates.email && updates.email !== user.email) {
    const [taken] = await db
      .select({ id: users.id })
      .from(users)
      .where(
        and(eq(sql`lower(${users.email})`, updates.email.toLowerCase()), ne(users.id, user.id)),
      );
    if (taken)
      throw fieldError(
        409,
        'EMAIL_TAKEN',
        'email',
        'Another account already uses that email address.',
      );
    updates.email = updates.email.toLowerCase();
  }

  if (Object.keys(updates).length === 0) return user;
  const [updated] = await db.update(users).set(updates).where(eq(users.id, user.id)).returning();
  if (!updated) throw new Error('Profile disappeared during update.');
  return updated;
}
