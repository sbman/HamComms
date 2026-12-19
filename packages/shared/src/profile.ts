import { z } from 'zod';
import { callsignSchema, emailSchema, fullNameSchema, phoneSchema } from './auth.ts';
import {
  DISTANCE_UNITS,
  homeLocationSchema,
  type DistanceUnit,
  type HomeLocationView,
} from './search.ts';

/** The gear icon set (Style Guide §5.2); the files live in Docs/ui-assets/icons/. */
export const GEAR_ICONS = [
  { name: 'handy-talkie', label: 'Handy talkie' },
  { name: 'mobile-rig', label: 'Mobile rig' },
  { name: 'base-station-rig', label: 'Base station rig' },
  { name: 'vertical-antenna', label: 'Vertical antenna' },
  { name: 'yagi-antenna', label: 'Yagi antenna' },
  { name: 'mast-tripod', label: 'Mast / tripod' },
  { name: 'coax', label: 'Coax / feedline' },
  { name: 'power-supply', label: 'Power supply' },
  { name: 'battery', label: 'Battery' },
  { name: 'solar-panel', label: 'Solar panel' },
  { name: 'generator', label: 'Generator' },
  { name: 'laptop', label: 'Laptop' },
  { name: 'headset', label: 'Headset' },
  { name: 'canopy', label: 'Pop-up canopy' },
  { name: 'portable-table', label: 'Portable table' },
  { name: 'folding-chair', label: 'Folding chair' },
  { name: 'gmrs-repeater', label: 'GMRS repeater' },
  { name: 'first-aid-kit', label: 'First aid kit' },
] as const;

export type GearIconName = (typeof GEAR_ICONS)[number]['name'];
export const GEAR_ICON_NAMES = GEAR_ICONS.map((i) => i.name) as [GearIconName, ...GearIconName[]];

export const THEME_PREFERENCES = ['system', 'dark', 'light'] as const;
export type ThemePreferenceValue = (typeof THEME_PREFERENCES)[number];

/**
 * U.S. amateur license classes, offered as a list; anyone else enters their
 * class as free text (FR-7.4). Advanced and Novice are no longer issued but
 * are still held and renewed.
 */
export const US_LICENSE_CLASSES = [
  'Technician',
  'General',
  'Amateur Extra',
  'Advanced',
  'Novice',
] as const;

/** Common bands, offered as toggles (FR-8.3). Anything else goes in "other bands". */
export const GEAR_BANDS = [
  { code: '160m', label: '160 m', group: 'HF' },
  { code: '80m', label: '80 m', group: 'HF' },
  { code: '60m', label: '60 m', group: 'HF' },
  { code: '40m', label: '40 m', group: 'HF' },
  { code: '30m', label: '30 m', group: 'HF' },
  { code: '20m', label: '20 m', group: 'HF' },
  { code: '17m', label: '17 m', group: 'HF' },
  { code: '15m', label: '15 m', group: 'HF' },
  { code: '12m', label: '12 m', group: 'HF' },
  { code: '10m', label: '10 m', group: 'HF' },
  { code: '6m', label: '6 m', group: 'VHF/UHF' },
  { code: '2m', label: '2 m', group: 'VHF/UHF' },
  { code: '1.25m', label: '1.25 m', group: 'VHF/UHF' },
  { code: '70cm', label: '70 cm', group: 'VHF/UHF' },
  { code: '33cm', label: '33 cm', group: 'VHF/UHF' },
  { code: '23cm', label: '23 cm', group: 'VHF/UHF' },
  { code: 'gmrs', label: 'GMRS', group: 'Other services' },
  { code: 'murs', label: 'MURS', group: 'Other services' },
] as const;
export type GearBand = (typeof GEAR_BANDS)[number]['code'];
export const GEAR_BAND_CODES = GEAR_BANDS.map((b) => b.code) as [GearBand, ...GearBand[]];
export const GEAR_BAND_LABELS = Object.fromEntries(
  GEAR_BANDS.map((b) => [b.code, b.label]),
) as Record<GearBand, string>;

/** Operating modes a radio supports (FR-8.3). */
export const GEAR_MODES = ['voice', 'packet', 'aprs', 'digital'] as const;
export type GearMode = (typeof GEAR_MODES)[number];
export const GEAR_MODE_LABELS: Record<GearMode, string> = {
  voice: 'Voice',
  packet: 'Packet',
  aprs: 'APRS',
  digital: 'Digital',
};

/** Optional text: trimmed, and empty means "not set". */
export const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, { error: `Use at most ${max} characters.` })
    .transform((v) => (v === '' ? null : v))
    .nullable();

export const optionalPhone = z
  .string()
  .trim()
  .transform((v) => (v === '' ? null : v))
  .pipe(phoneSchema.nullable())
  .nullable();

/**
 * Profile fields a user can change for themselves (FR-7.5). The sign-in
 * email is changed by an Administrator. Operator-only fields are ignored for
 * Event Organizers.
 */
export const profileUpdateSchema = z.object({
  fullName: fullNameSchema.optional(),
  /** Empty clears it: allowed for Event Organizers, whose callsign is optional (FR-7.19). */
  callsign: z.union([callsignSchema, z.literal('')]).optional(),
  mobilePhone: optionalPhone.optional(),
  secondaryPhone: optionalPhone.optional(),
  mailingAddress: optionalText(500).optional(),
  tshirtSize: optionalText(20).optional(),
  licenseClass: optionalText(50).optional(),
  emergencyContactName: optionalText(100).optional(),
  emergencyContactPhone: optionalPhone.optional(),
  contactSharing: z.boolean().optional(),
  /** FR-7.8 (b): share phone and email with the members of my groups. */
  groupContactSharing: z.boolean().optional(),
  themePreference: z.enum(THEME_PREFERENCES).optional(),
  /** FR-7.11: from a place lookup; null removes it. */
  homeLocation: homeLocationSchema.nullable().optional(),
  /** FR-7.12 */
  distanceUnit: z.enum(DISTANCE_UNITS).nullable().optional(),
  /** FR-7.13 */
  operatorSearchOptIn: z.boolean().optional(),
});

/** What an Administrator may also change on someone else's profile (FR-7.6). */
export const adminProfileUpdateSchema = profileUpdateSchema.extend({
  email: emailSchema.optional(),
});

export interface Profile {
  id: string;
  email: string;
  kind: 'operator' | 'organizer';
  fullName: string;
  callsign: string | null;
  mobilePhone: string | null;
  secondaryPhone: string | null;
  mailingAddress: string | null;
  tshirtSize: string | null;
  licenseClass: string | null;
  emergencyContactName: string | null;
  emergencyContactPhone: string | null;
  /** FR-7.8 (a): share phone and email with my event teams and their Organizers. */
  contactSharing: boolean;
  /** FR-7.8 (b): share them with the members of my groups. */
  groupContactSharing: boolean;
  themePreference: ThemePreferenceValue;
  /** FR-7.15: earlier callsigns, newest first. */
  previousCallsigns: string[];
  /** FR-7.11: the member's own home location, without its point. */
  homeLocation: HomeLocationView | null;
  distanceUnit: DistanceUnit | null;
  operatorSearchOptIn: boolean;
}

/** A callsign change with its licence check, as Administrators see it (FR-7.14, FR-7.16). */
export interface CallsignChangeView {
  oldCallsign: string;
  newCallsign: string;
  changedAt: string;
  /** "themselves", or the Administrator's name. */
  changedBy: string;
  licence: {
    result:
      'match' | 'name_mismatch' | 'not_found' | 'inactive' | 'unavailable' | 'not_checked' | null;
    source: 'callook' | null;
    name: string | null;
    checkedAt: string | null;
  };
}

export const gearItemSchema = z.object({
  categoryId: z.uuid({ error: 'Choose a category.' }),
  /** Make and model, or anything that tells items apart. Optional (FR-8.2). */
  description: optionalText(200),
  quantity: z.number().int().min(1, { error: 'At least 1.' }).max(99, { error: 'At most 99.' }),
  notes: optionalText(1000),
  /** Common bands, toggled on (FR-8.3). Radios only. */
  bandCodes: z.array(z.enum(GEAR_BAND_CODES)).max(GEAR_BAND_CODES.length),
  /** Anything not in the band list, e.g. "220 MHz" or a frequency range. Radios only. */
  otherBands: optionalText(100),
  modes: z.array(z.enum(GEAR_MODES)).max(GEAR_MODES.length),
  powerWatts: z
    .number()
    .int()
    .min(0, { error: 'Enter 0 or more.' })
    .max(10000, { error: 'At most 10,000 W.' })
    .nullable(),
});

export interface GearCategory {
  id: string;
  name: string;
  icon: GearIconName | null;
  /** Radios have bands, modes and power output; other gear doesn't (FR-8.3). */
  isRadio: boolean;
  sortOrder: number;
  archived: boolean;
}

export interface GearItem {
  id: string;
  categoryId: string;
  categoryName: string;
  icon: GearIconName | null;
  isRadio: boolean;
  description: string | null;
  quantity: number;
  notes: string | null;
  bandCodes: GearBand[];
  otherBands: string | null;
  modes: GearMode[];
  powerWatts: number | null;
}

/** What to call a gear item: its description, or its category if it has none. */
export const gearItemName = (item: Pick<GearItem, 'description' | 'categoryName'>) =>
  item.description ?? item.categoryName;

export const gearCategorySchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, { error: 'Enter a name.' })
    .max(60, { error: 'Use at most 60 characters.' }),
  icon: z.enum(GEAR_ICON_NAMES).nullable(),
  isRadio: z.boolean(),
});

/** One row of the Administrator's operator directory (FR-8.5). */
export interface OperatorSummary {
  id: string;
  callsign: string | null;
  fullName: string;
  email: string;
  mobilePhone: string | null;
  tshirtSize: string | null;
  active: boolean;
  /** Gear categories this operator owns, with item counts. */
  gear: { categoryId: string; categoryName: string; icon: GearIconName | null; quantity: number }[];
}

/** Organization settings everyone signed in may read. */
export interface PublicSettings {
  organizationName: string;
  tshirtSizes: string[];
  defaultTimeZone: string;
}
