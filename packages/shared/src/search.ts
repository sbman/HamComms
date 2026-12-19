import { z } from 'zod';

/**
 * A home location as the member confirms it from a place lookup (FR-7.11,
 * TR-2.14). The server rounds the point to about 1 km before storing it
 * (TR-4.13); the label is the member's own, never shown to others.
 */
export const homeLocationSchema = z.object({
  label: z.string().trim().min(1).max(200),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  countryCode: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{2}$/)
    .nullable(),
  regionName: z.string().trim().max(100).nullable(),
  county: z.string().trim().max(100).nullable(),
});
export type HomeLocationInput = z.input<typeof homeLocationSchema>;

/** What a member sees of their own home location: never the point. */
export interface HomeLocationView {
  label: string;
  countryCode: string | null;
  regionName: string | null;
  county: string | null;
}

export const DISTANCE_UNITS = ['mi', 'km'] as const;
export type DistanceUnit = (typeof DISTANCE_UNITS)[number];
export const KM_PER_MILE = 1.609344;

/** "12 mi" or "19 km" from kilometres (FR-7.12). */
export function formatDistance(km: number, unit: DistanceUnit): string {
  const value = unit === 'mi' ? km / KM_PER_MILE : km;
  return `${value < 10 ? value.toFixed(1) : Math.round(value)} ${unit}`;
}

/** Miles or kilometres to kilometres. */
export const toKm = (value: number, unit: DistanceUnit) =>
  unit === 'mi' ? value * KM_PER_MILE : value;

const csvIds = z
  .string()
  .optional()
  .transform((v) => (v ? v.split(',').filter(Boolean) : []))
  .pipe(z.array(z.uuid()).max(50));

/**
 * Event search (FR-19.1): every filter optional. `near` is `home` or
 * `lat,lng` of a place the member looked up; `within` is in kilometres.
 */
export const eventSearchSchema = z.object({
  archived: z.stringbool().default(false),
  near: z
    .union([z.literal('home'), z.string().regex(/^-?\d{1,2}(\.\d+)?,-?\d{1,3}(\.\d+)?$/)])
    .optional(),
  within: z.coerce.number().positive().max(20000).optional(),
  region: z.string().trim().max(100).optional(),
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
  types: csvIds,
  groupId: z.uuid().optional(),
  /** Gear categories any station needs. */
  gear: csvIds,
  /** Only events needing gear the member has (FR-19.1). */
  myGear: z.stringbool().default(false),
  /** Only events open for requests. */
  open: z.stringbool().default(false),
  /** Only events whose stations still need operators. */
  needsOperators: z.stringbool().default(false),
  sort: z.enum(['date', 'distance', 'mine']).default('date'),
  /**
   * FR-19.6: only the member's own events: managed, linked as Event
   * Organizer, assigned, asked to work (not withdrawn) or invited to.
   */
  mine: z.stringbool().default(false),
});
export type EventSearch = z.input<typeof eventSearchSchema>;

/**
 * A public event summary (FR-20.2): the only fields a visitor sees. No
 * name, exact dates, venue, place below county, owner or people (FR-20.3).
 */
export interface PublicEventSummary {
  /** An opaque key for lists; not the event's id. */
  key: string;
  eventTypeName: string;
  countryCode: string | null;
  regionName: string | null;
  county: string | null;
  /** YYYY-MM */
  month: string;
  days: number;
  stationCount: number;
  positions: number;
  openPositions: number;
  gearNeeded: string[];
  requestsOpen: boolean;
}

export const publicEventSearchSchema = z.object({
  region: z.string().trim().max(100).optional(),
  type: z.string().trim().max(60).optional(),
  gear: z.string().trim().max(60).optional(),
});

/** An opted-in operator found near an event (FR-8.5): no contact details or home. */
export interface OperatorSearchResult {
  userId: string;
  fullName: string;
  callsign: string | null;
  countryCode: string | null;
  regionName: string | null;
  county: string | null;
  distanceKm: number;
  gear: string[];
  /** Already invited to, requested or working this event. */
  involved: boolean;
}
