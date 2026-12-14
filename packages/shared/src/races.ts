import { z } from 'zod';
import { emailSchema } from './auth.ts';
import { optionalPhone, optionalText, type GearIconName } from './profile.ts';
import type { Availability, RequestStatus } from './requests.ts';
import { isLocalDateTime, isValidTimeZone } from './time.ts';

/** Race status (FR-4.3). Only Administrators cancel a race or bring it back (FR-4.1). */
export const RACE_STATUSES = ['planned', 'open', 'staffed', 'completed', 'cancelled'] as const;
export type RaceStatus = (typeof RACE_STATUSES)[number];
export const RACE_STATUS_LABELS: Record<RaceStatus, string> = {
  planned: 'Planned',
  open: 'Open for requests',
  staffed: 'Staffed',
  completed: 'Completed',
  cancelled: 'Cancelled',
};

const isoDate = z.iso.date({ error: 'Enter a date.' });

/** Race details a race manager edits (FR-4.2–4.6). */
export const raceFieldsSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, { error: 'Enter the race name.' })
    .max(120, { error: 'Use at most 120 characters.' }),
  startDate: isoDate,
  endDate: isoDate,
  timeZone: z.string().refine(isValidTimeZone, { error: 'Choose a time zone from the list.' }),
  venue: optionalText(200),
  trackingSystem: optionalText(100),
  status: z.enum(RACE_STATUSES),
});

const endNotBeforeStart = (race: { startDate: string; endDate: string }, ctx: z.RefinementCtx) => {
  if (race.endDate < race.startDate)
    ctx.addIssue({
      code: 'custom',
      path: ['endDate'],
      message: 'The last day can’t be before the first day.',
    });
};

export const raceSchema = raceFieldsSchema.superRefine(endNotBeforeStart);

/** Copy a race as the start of a new one, e.g. next year's event (FR-4.10). */
export const raceCopySchema = z
  .object({ name: raceFieldsSchema.shape.name, startDate: isoDate })
  .strict();

/** A race organizer contact (FR-4.5), optionally linked to a Race Organizer account. */
export const raceContactSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, { error: 'Enter a name.' })
    .max(100, { error: 'Use at most 100 characters.' }),
  phone: optionalPhone,
  email: z
    .string()
    .trim()
    .transform((v) => (v === '' ? null : v))
    .pipe(emailSchema.nullable())
    .nullable(),
  notes: optionalText(500),
  userId: z.uuid().nullable(),
});

/** Rich-text documentation and guidelines (FR-4.7, FR-4.8); sanitized on the server. */
export const RACE_DOCUMENT_KINDS = ['documentation', 'guidelines'] as const;
export type RaceDocumentKind = (typeof RACE_DOCUMENT_KINDS)[number];
export const raceDocumentSchema = z.object({
  html: z.string().max(200_000, { error: 'The text is too long.' }),
});

const requiredGearSchema = z.object({
  categoryId: z.uuid({ error: 'Choose a category.' }),
  quantity: z.number().int().min(1, { error: 'At least 1.' }).max(99, { error: 'At most 99.' }),
  notes: optionalText(200),
});

const coordinate = (min: number, max: number) =>
  z
    .number({ error: 'Enter a number.' })
    .min(min, { error: `Between ${min} and ${max}.` })
    .max(max, { error: `Between ${min} and ${max}.` })
    .nullable();

/**
 * A station (FR-5.1–5.6) and its required gear (FR-6.1, FR-6.2). Times are
 * wall-clock times in the race's time zone ("2027-06-14T06:30").
 */
export const stationFieldsSchema = z.object({
  number: z
    .number({ error: 'Enter a number.' })
    .int({ error: 'Use a whole number.' })
    .min(0, { error: 'Use 0 or more.' })
    .max(999, { error: 'At most 999.' }),
  name: z
    .string()
    .trim()
    .min(1, { error: 'Enter the station name.' })
    .max(100, { error: 'Use at most 100 characters.' }),
  location: optionalText(300),
  latitude: coordinate(-90, 90),
  longitude: coordinate(-180, 180),
  opensAt: z.string().refine(isLocalDateTime, { error: 'Enter a date and time.' }),
  closesAt: z.string().refine(isLocalDateTime, { error: 'Enter a date and time.' }),
  slots: z.number().int().min(1, { error: 'At least 1.' }).max(50, { error: 'At most 50.' }),
  notes: optionalText(1000),
  /** The station coordinating the race's communications; at most one per race. */
  isNetControl: z.boolean(),
  requiredGear: z.array(requiredGearSchema).max(30),
});

export const stationRules = (
  station: Pick<
    z.output<typeof stationFieldsSchema>,
    'opensAt' | 'closesAt' | 'latitude' | 'longitude'
  >,
  ctx: z.RefinementCtx,
) => {
  // FR-5.4. Same-format local times compare correctly as text.
  if (isLocalDateTime(station.opensAt) && station.closesAt <= station.opensAt)
    ctx.addIssue({
      code: 'custom',
      path: ['closesAt'],
      message: 'The station must close after it opens.',
    });
  if ((station.latitude === null) !== (station.longitude === null))
    ctx.addIssue({
      code: 'custom',
      path: [station.latitude === null ? 'latitude' : 'longitude'],
      message: 'Enter both latitude and longitude, or neither.',
    });
};

export const stationSchema = stationFieldsSchema.superRefine(stationRules);

export interface RacePerson {
  id: string;
  fullName: string;
  callsign: string | null;
  /** Present only when the viewer may see them (TR-5.11). */
  email?: string;
  mobilePhone?: string | null;
}

export interface RaceContact {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  notes: string | null;
  userId: string | null;
}

export interface RaceSummary {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  timeZone: string;
  venue: string | null;
  status: RaceStatus;
  stationCount: number;
  slotCount: number;
  /** The viewer's roles in this race. */
  myRoles: ('coordinator' | 'organizer')[];
  /** The viewer's request status for this race, if they made one (FR-9.3). */
  myRequest: { status: RequestStatus; availability: Availability } | null;
}

export interface RaceDetail extends RaceSummary {
  /** Archived races are read-only and seen only by Administrators (FR-15.4, FR-15.6). */
  archived: boolean;
  trackingSystem: string | null;
  contacts: RaceContact[];
  coordinators: RacePerson[];
  /** Linked Race Organizer accounts; listed for race managers only. */
  organizers: RacePerson[];
  /** What the viewer may do (the API enforces the same rules). */
  permissions: {
    manage: boolean;
    administer: boolean;
    linkOrganizers: boolean;
    /** See the coverage screen (race managers; Race Organizers read-only). */
    viewStaffing: boolean;
    /** See the race team (FR-10.3). */
    viewTeam: boolean;
  };
}

export interface RequiredGear {
  categoryId: string;
  categoryName: string;
  icon: GearIconName | null;
  quantity: number;
  notes: string | null;
}

export interface Station {
  id: string;
  number: number;
  name: string;
  location: string | null;
  latitude: number | null;
  longitude: number | null;
  /** UTC instants (ISO 8601). */
  opensAt: string;
  closesAt: string;
  slots: number;
  notes: string | null;
  isNetControl: boolean;
  requiredGear: RequiredGear[];
}

/**
 * The number a new station gets: the lowest one not yet used, starting at 0,
 * so the first station (usually Net Control) is 00.
 */
export function nextStationNumber(stations: readonly { number: number }[]): number {
  const used = new Set(stations.map((s) => s.number));
  let next = 0;
  while (used.has(next)) next += 1;
  return next;
}

export interface RaceFile {
  id: string;
  name: string;
  contentType: string;
  sizeBytes: number;
  uploadedAt: string;
  uploadedBy: string | null;
}

export interface RaceDocuments {
  documentation: string;
  guidelines: string;
}

/** A map link for a station with coordinates (FR-5.8). */
export const mapLink = (station: { latitude: number | null; longitude: number | null }) =>
  station.latitude === null || station.longitude === null
    ? null
    : `https://www.openstreetmap.org/?mlat=${station.latitude}&mlon=${station.longitude}#map=15/${station.latitude}/${station.longitude}`;
