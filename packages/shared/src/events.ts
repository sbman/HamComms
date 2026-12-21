import { z } from 'zod';
import { emailSchema } from './auth.ts';
import type { GroupRef } from './groups.ts';
import { optionalPhone, optionalText, type GearIconName } from './profile.ts';
import type { Availability, RequestStatus } from './requests.ts';
import { isLocalDateTime, isValidTimeZone } from './time.ts';

/**
 * Event status (FR-4.3). A Draft is seen only by its event managers; only the
 * event's Event Administrator cancels it or brings it back (FR-4.1).
 */
export const EVENT_STATUSES = [
  'draft',
  'planned',
  'open',
  'staffed',
  'completed',
  'cancelled',
] as const;
export type EventStatus = (typeof EVENT_STATUSES)[number];
export const EVENT_STATUS_LABELS: Record<EventStatus, string> = {
  draft: 'Draft',
  planned: 'Planned',
  open: 'Open for requests',
  staffed: 'Staffed',
  completed: 'Completed',
  cancelled: 'Cancelled',
};

/**
 * Who can see and request to work an event (FR-4.18, FR-4.19).
 */
export const EVENT_VISIBILITIES = ['public', 'group', 'invite'] as const;
export type EventVisibility = (typeof EVENT_VISIBILITIES)[number];
export const EVENT_VISIBILITY_LABELS: Record<EventVisibility, string> = {
  public: 'Public',
  group: 'Group',
  invite: 'Invite only',
};
export const EVENT_VISIBILITY_HELP: Record<EventVisibility, string> = {
  public: 'Every operator can see this event, find it and ask to work it.',
  group: 'Only the members of the group you choose can see it and ask to work it.',
  invite: 'Only the operators you invite can see this event and ask to work it.',
};

const isoDate = z.iso.date({ error: 'Enter a date.' });

const coordinate = (min: number, max: number) =>
  z
    .number({ error: 'Enter a number.' })
    .min(min, { error: `Between ${min} and ${max}.` })
    .max(max, { error: `Between ${min} and ${max}.` })
    .nullable();

/** ISO 3166-1 alpha-2 country code, e.g. US (FR-4.14). */
export const countryCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z]{2}$/, { error: 'Use the two-letter country code, e.g. US or GB.' });

const pointPair = (
  place: { latitude: number | null; longitude: number | null },
  ctx: z.RefinementCtx,
) => {
  if ((place.latitude === null) !== (place.longitude === null))
    ctx.addIssue({
      code: 'custom',
      path: [place.latitude === null ? 'latitude' : 'longitude'],
      message: 'Enter both latitude and longitude, or neither.',
    });
};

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
  eventTypeId: z.uuid({ error: 'Choose the kind of event.' }),
  venue: optionalText(200),
  /** The place as an address or description (FR-4.3). Place fields default to none. */
  location: optionalText(300).default(null),
  latitude: coordinate(-90, 90).default(null),
  longitude: coordinate(-180, 180).default(null),
  /** The region (FR-4.14): looked up, corrected or typed. */
  countryCode: z
    .union([z.literal('').transform(() => null), countryCodeSchema])
    .nullable()
    .default(null),
  regionName: optionalText(100).default(null),
  regionCode: z
    .union([
      z.literal('').transform(() => null),
      z
        .string()
        .trim()
        .toUpperCase()
        .regex(/^[A-Z]{2}-[A-Z0-9]{1,3}$/, { error: 'Use a code like US-CO.' }),
    ])
    .nullable()
    .default(null),
  /** FR-4.14: county or district (second-level division), and city or town. */
  county: optionalText(100).default(null),
  locality: optionalText(100).default(null),
  /** The point and region came from a lookup (its attribution is shown, TR-13.6). */
  geocoded: z.boolean().default(false),
  trackingMethod: optionalText(100),
  status: z.enum(EVENT_STATUSES),
  visibility: z.enum(EVENT_VISIBILITIES).default('public'),
  /** FR-4.19: the group whose members see it, for Group visibility. */
  visibleGroupId: z.uuid({ error: 'Choose the group.' }).nullable().default(null),
  /** FR-4.23: Public events appear on the public page unless this is false. */
  publicListing: z.boolean().default(true),
});

/** Cross-field rules for an event: the dates, and a whole map point or none. */
export const eventRules = (
  event: {
    startDate: string;
    endDate: string;
    latitude: number | null;
    longitude: number | null;
    visibility?: EventVisibility;
    visibleGroupId?: string | null;
  },
  ctx: z.RefinementCtx,
) => {
  if (event.endDate < event.startDate)
    ctx.addIssue({
      code: 'custom',
      path: ['endDate'],
      message: 'The last day can’t be before the first day.',
    });
  pointPair(event, ctx);
  if (event.visibility === 'group' && !event.visibleGroupId)
    ctx.addIssue({ code: 'custom', path: ['visibleGroupId'], message: 'Choose the group.' });
};

export const eventSchema = eventFieldsSchema.superRefine(eventRules);

/** Creating an event: the same, plus who owns it: you, or a group you manage (FR-4.1, FR-17.10). */
export const eventCreateSchema = eventFieldsSchema
  .extend({ ownerGroupId: z.uuid().nullable().default(null) })
  .superRefine(eventRules);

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
  /** FR-5.11: moves around; `location` describes its route or area, and it has no map point. */
  isMobile: z.boolean().default(false),
  requiredGear: z.array(requiredGearSchema).max(30),
});

export const stationRules = (
  station: Pick<
    z.output<typeof stationFieldsSchema>,
    'opensAt' | 'closesAt' | 'latitude' | 'longitude' | 'isMobile'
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
  pointPair(station, ctx);
  if (station.isMobile && station.latitude !== null)
    ctx.addIssue({
      code: 'custom',
      path: ['latitude'],
      message: 'A mobile station has no fixed point; describe its route or area instead.',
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
  /** FR-4.13 */
  eventTypeName: string;
  /** FR-4.14: the region, e.g. Colorado, US. */
  countryCode: string | null;
  regionName: string | null;
  /** County or district, and city or town (FR-4.14). */
  county: string | null;
  locality: string | null;
  /** FR-4.18 */
  visibility: EventVisibility;
  /** FR-17.10: the group that owns it, if a group does. */
  ownerGroup: GroupRef | null;
  /** FR-4.19: the group whose members see it, for Group visibility. */
  visibleGroup: GroupRef | null;
  /** FR-4.20: the viewer has an open invitation to work it. */
  invited: boolean;
  /** FR-19.6: the viewer is assigned to work it. */
  assigned: boolean;
  /** FR-19.2: from the search's starting point, when there is one and the event has a point. */
  distanceKm: number | null;
  /** FR-19.2: the most operators any station is still short at once, added up over stations. */
  openPositions: number;
  /** FR-19.2: gear categories its stations need, by name. */
  gearNeeded: string[];
}

export type EventRole = 'owner' | 'coordinator' | 'organizer';

export interface EventDetail extends EventSummary {
  eventTypeId: string;
  location: string | null;
  latitude: number | null;
  longitude: number | null;
  regionCode: string | null;
  /** The point and region came from Nominatim; show its attribution (TR-13.6). */
  geocoded: boolean;
  publicListing: boolean;
  /** FR-13.5: its reports are shared with all members. */
  reportsShared: boolean;
  /** FR-4.10: the same event in earlier years (copies of copies), newest first, that the viewer can see. */
  earlierYears: { id: string; name: string; startDate: string }[];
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
  isMobile: boolean;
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

/**
 * "Fort Collins, Larimer County, Colorado, US", or null when the place isn't
 * known (FR-4.14). Without the city for public summaries (FR-20.2).
 */
export function regionLabel(
  place: {
    countryCode: string | null;
    regionName: string | null;
    county?: string | null;
    locality?: string | null;
  },
  options: { withLocality?: boolean } = {},
): string | null {
  const parts = [
    options.withLocality === false ? null : place.locality,
    place.county,
    place.regionName,
    place.countryCode,
  ].filter(Boolean);
  return parts.length ? parts.join(', ') : null;
}

/** A kind of event (FR-4.13). */
export interface EventTypeOption {
  id: string;
  name: string;
  sortOrder: number;
  archived: boolean;
}

export const eventTypeSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, { error: 'Enter a name.' })
    .max(60, { error: 'Use at most 60 characters.' }),
});

/** A place found by a lookup (TR-2.14, TR-13.8), with a suggested time zone. */
export interface PlaceMatch {
  label: string;
  latitude: number;
  longitude: number;
  countryCode: string | null;
  regionName: string | null;
  regionCode: string | null;
  county: string | null;
  locality: string | null;
  /** IANA time zone at the point. */
  timeZone: string | null;
}

export const placeLookupSchema = z.object({
  query: z
    .string()
    .trim()
    .min(3, { error: 'Enter at least 3 characters.' })
    .max(200, { error: 'Use at most 200 characters.' }),
});

/** A point chosen on a map, for the address there (FR-4.25). */
export const placeReverseSchema = z.object({
  latitude: z.coerce.number().min(-90).max(90),
  longitude: z.coerce.number().min(-180).max(180),
});

/** Nominatim's data licence requires this wherever its results are shown (TR-13.6). */
export const OSM_ATTRIBUTION = '© OpenStreetMap contributors';

/** Inviting operators to an event (FR-4.20): callsigns or email addresses, one per line. */
export const eventInvitationsCreateSchema = z.object({
  people: z
    .array(z.string().trim().min(1).max(254))
    .min(1, { error: 'Enter at least one callsign or email address.' })
    .max(100, { error: 'Invite at most 100 people at once.' }),
});

export type EventInvitationStatus = 'invited' | 'requested' | 'declined' | 'withdrawn';

export const EVENT_INVITATION_STATUS_LABELS: Record<EventInvitationStatus, string> = {
  invited: 'Invited',
  requested: 'Requested',
  declined: 'Declined',
  withdrawn: 'Withdrawn',
};

/** An invitation to work an event, as its managers see it (FR-4.21). */
export interface EventInvitationSummary {
  id: string;
  /** Only for people who aren't members yet: a member's address is never shown (FR-7.10, FR-8.5). */
  email: string | null;
  /** The member, once they have an account. */
  person: { id: string; fullName: string; callsign: string | null } | null;
  /** True while they haven't yet accepted their HamComms invitation. */
  newMember: boolean;
  status: EventInvitationStatus;
  invitedBy: string | null;
  createdAt: string;
}
