import { z } from 'zod';
import { emailSchema } from './auth.ts';
import { optionalPhone, optionalText, type GearIconName } from './profile.ts';
import type { Availability, RequestStatus } from './requests.ts';
import { isLocalDateTime, isValidTimeZone } from './time.ts';

/** Event status (FR-4.3). Only Administrators cancel an event or bring it back (FR-4.1). */
export const EVENT_STATUSES = ['planned', 'open', 'staffed', 'completed', 'cancelled'] as const;
export type EventStatus = (typeof EVENT_STATUSES)[number];
export const EVENT_STATUS_LABELS: Record<EventStatus, string> = {
  planned: 'Planned',
  open: 'Open for requests',
  staffed: 'Staffed',
  completed: 'Completed',
  cancelled: 'Cancelled',
};

const isoDate = z.iso.date({ error: 'Enter a date.' });

/** Event details an event manager edits (FR-4.2–4.6). */
export const eventFieldsSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, { error: 'Enter the event name.' })
    .max(120, { error: 'Use at most 120 characters.' }),
  startDate: isoDate,
  endDate: isoDate,
  timeZone: z.string().refine(isValidTimeZone, { error: 'Choose a time zone from the list.' }),
  venue: optionalText(200),
  trackingMethod: optionalText(100),
  status: z.enum(EVENT_STATUSES),
});

const endNotBeforeStart = (event: { startDate: string; endDate: string }, ctx: z.RefinementCtx) => {
  if (event.endDate < event.startDate)
    ctx.addIssue({
      code: 'custom',
      path: ['endDate'],
      message: 'The last day can’t be before the first day.',
    });
};

export const eventSchema = eventFieldsSchema.superRefine(endNotBeforeStart);

/** Copy an event as the start of a new one, e.g. next year's event (FR-4.10). */
export const eventCopySchema = z
  .object({ name: eventFieldsSchema.shape.name, startDate: isoDate })
  .strict();

/** An event organizer contact (FR-4.5), optionally linked to an Event Organizer account. */
export const eventContactSchema = z.object({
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
export const EVENT_DOCUMENT_KINDS = ['documentation', 'guidelines'] as const;
export type EventDocumentKind = (typeof EVENT_DOCUMENT_KINDS)[number];
export const eventDocumentSchema = z.object({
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
 * wall-clock times in the event's time zone ("2027-06-14T06:30").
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
  /** The station coordinating the event's communications; at most one per event. */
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

export interface EventPerson {
  id: string;
  fullName: string;
  callsign: string | null;
  /** Present only when the viewer may see them (TR-5.11). */
  email?: string;
  mobilePhone?: string | null;
}

export interface EventContact {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  notes: string | null;
  userId: string | null;
}

export interface EventSummary {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  timeZone: string;
  venue: string | null;
  status: EventStatus;
  stationCount: number;
  slotCount: number;
  /** The viewer's roles in this event: owner is its Event Administrator (FR-1.18). */
  myRoles: EventRole[];
  /** FR-4.17: suspended by an Administrator; only its managers and Administrators see it. */
  suspended: boolean;
  /** The viewer's request status for this event, if they made one (FR-9.3). */
  myRequest: { status: RequestStatus; availability: Availability } | null;
}

export type EventRole = 'owner' | 'coordinator' | 'organizer';

export interface EventDetail extends EventSummary {
  /** Archived events are read-only, seen only by their Event Administrators and Administrators (FR-15.4, FR-15.6). */
  archived: boolean;
  /** The Event Administrator who owns it; null when it has none and is read-only (FR-1.17). */
  owner: EventPerson | null;
  /** Why it was suspended; shown to its managers and Administrators (FR-4.17). */
  suspension: { at: string; reason: string } | null;
  /** An offer to hand it to another Event Administrator, waiting for them (FR-4.16). */
  transfer: { toUserId: string; toName: string; offeredAt: string } | null;
  trackingMethod: string | null;
  contacts: EventContact[];
  coordinators: EventPerson[];
  /** Linked Event Organizer accounts; listed for event managers only. */
  organizers: EventPerson[];
  /** What the viewer may do (the API enforces the same rules). */
  permissions: {
    /** Edit the event: its Event Administrator and Event Coordinators (FR-1.6). */
    manage: boolean;
    /** Cancel, copy, delete, archive, transfer, appoint Coordinators: its Event Administrator (FR-1.18). */
    administer: boolean;
    linkOrganizers: boolean;
    /** Archive or unarchive it: its Event Administrator (FR-1.18, FR-15.1). */
    archive: boolean;
    /** Offer it to another Event Administrator: its Event Administrator, or an Administrator (FR-4.16). */
    transfer: boolean;
    /** Suspend it or lift a suspension: Administrators (FR-4.17). */
    suspend: boolean;
    /** See the coverage screen (event managers; Event Organizers read-only). */
    viewStaffing: boolean;
    /** See the event team (FR-10.3). */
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

export interface EventFile {
  id: string;
  name: string;
  contentType: string;
  sizeBytes: number;
  uploadedAt: string;
  uploadedBy: string | null;
}

export interface EventDocuments {
  documentation: string;
  guidelines: string;
}

/** A map link for a station with coordinates (FR-5.8). */
export const mapLink = (station: { latitude: number | null; longitude: number | null }) =>
  station.latitude === null || station.longitude === null
    ? null
    : `https://www.openstreetmap.org/?mlat=${station.latitude}&mlon=${station.longitude}#map=15/${station.latitude}/${station.longitude}`;
