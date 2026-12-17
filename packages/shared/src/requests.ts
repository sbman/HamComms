import { z } from 'zod';
import { optionalText, type GearIconName } from './profile.ts';
import type { EventStatus } from './events.ts';
import { isLocalDateTime } from './time.ts';

/** An operator's availability for an event (FR-10.1). */
export const AVAILABILITIES = ['available', 'maybe', 'not_available'] as const;
export type Availability = (typeof AVAILABILITIES)[number];
export const AVAILABILITY_LABELS: Record<Availability, string> = {
  available: 'Available',
  maybe: 'Maybe',
  not_available: 'Not available',
};

/** Request status (FR-10.8). Assigned and Not Assigned are set by event managers (Phase 7). */
export const REQUEST_STATUSES = ['pending', 'assigned', 'not_assigned', 'withdrawn'] as const;
export type RequestStatus = (typeof REQUEST_STATUSES)[number];
export const REQUEST_STATUS_LABELS: Record<RequestStatus, string> = {
  pending: 'Pending',
  assigned: 'Assigned',
  not_assigned: 'Not assigned',
  withdrawn: 'Withdrawn',
};

const localTime = z
  .string()
  .refine(isLocalDateTime, { error: 'Enter a date and time.' })
  .nullable();

/**
 * A request to work an event (FR-10.1–10.5). Stations are in order of
 * preference; `anyStation` means the operator will also work any other
 * station (or any station at all, when none is listed). Times are event-local
 * wall-clock times.
 */
export const eventRequestFieldsSchema = z.object({
  availability: z.enum(AVAILABILITIES, { error: 'Choose your availability.' }),
  stationIds: z.array(z.uuid()).max(20),
  anyStation: z.boolean(),
  gearItemIds: z.array(z.uuid()).max(50),
  availableFrom: localTime,
  availableUntil: localTime,
  notes: optionalText(1000),
});

export const eventRequestRules = (
  request: Pick<
    z.output<typeof eventRequestFieldsSchema>,
    'availability' | 'availableFrom' | 'availableUntil' | 'stationIds' | 'anyStation'
  >,
  ctx: z.RefinementCtx,
) => {
  const { availableFrom: from, availableUntil: until } = request;
  if ((from === null) !== (until === null))
    ctx.addIssue({
      code: 'custom',
      path: [from === null ? 'availableFrom' : 'availableUntil'],
      message: 'Enter both times, or neither.',
    });
  else if (from !== null && until !== null && until <= from)
    ctx.addIssue({
      code: 'custom',
      path: ['availableUntil'],
      message: 'The end must be after the start.',
    });
  if (new Set(request.stationIds).size !== request.stationIds.length)
    ctx.addIssue({ code: 'custom', path: ['stationIds'], message: 'List each station once.' });
  else if (
    request.availability !== 'not_available' &&
    request.stationIds.length === 0 &&
    !request.anyStation
  )
    ctx.addIssue({
      code: 'custom',
      path: ['stationIds'],
      message: 'Choose at least one station, or Any station.',
    });
};

export const eventRequestSchema = eventRequestFieldsSchema.superRefine(eventRequestRules);

/** The signed-in operator's own request for one event. */
export interface MyEventRequest {
  id: string;
  availability: Availability;
  status: RequestStatus;
  /** Station preferences, first choice first. */
  stations: { id: string; number: number; name: string }[];
  /** Will work any station: after the listed ones, or anywhere when none are listed. */
  anyStation: boolean;
  gear: { id: string; description: string; icon: GearIconName | null }[];
  /** UTC instants, or null for the whole event. */
  availableFrom: string | null;
  availableUntil: string | null;
  notes: string | null;
  updatedAt: string;
}

/** What an operator may do with their request for an event right now (FR-10.6, FR-10.7). */
export interface RequestWindow {
  /** A new request can be made: the event is Open for Requests and hasn't started. */
  canCreate: boolean;
  /** An existing request can be changed or withdrawn: the event hasn't started. */
  canChange: boolean;
  /** Why not, in words, when either is false. */
  reason: string | null;
}

/** One row of My Requests (FR-10.8). */
export interface MyRequestSummary {
  id: string;
  eventId: string;
  eventName: string;
  startDate: string;
  endDate: string;
  timeZone: string;
  eventStatus: EventStatus;
  availability: Availability;
  status: RequestStatus;
  stations: { number: number; name: string }[];
  anyStation: boolean;
  updatedAt: string;
}
