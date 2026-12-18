import { eventFieldsSchema, eventRules, type EventDetail } from '@hamcomms/shared';
import { z } from 'zod';

/** Empty text means "not given"; anything else must be a number. */
const optionalNumber = (schema: typeof eventFieldsSchema.shape.latitude) =>
  z
    .string()
    .trim()
    .transform((v) => (v === '' ? null : Number(v)))
    .pipe(schema.unwrap());

/** A group chosen from a list; empty means none. */
const optionalGroup = z
  .string()
  .transform((v) => (v === '' ? null : v))
  .pipe(z.uuid({ error: 'Choose the group.' }).nullable());

// The form keeps the map point as typed text, and groups as chosen options.
export const eventFormSchema = eventFieldsSchema
  .extend({
    latitude: optionalNumber(eventFieldsSchema.shape.latitude),
    longitude: optionalNumber(eventFieldsSchema.shape.longitude),
    visibleGroupId: optionalGroup,
    /** FR-17.10: only when creating: the group that will own it. */
    ownerGroupId: optionalGroup,
  })
  .superRefine(eventRules);
export type EventFormInput = z.input<typeof eventFormSchema>;

/** The form's starting values for an event (or a new one). */
export function eventFormValues(
  event: Partial<EventDetail> & { timeZone: string },
): EventFormInput {
  const today = new Date().toISOString().slice(0, 10);
  return {
    name: event.name ?? '',
    eventTypeId: event.eventTypeId ?? '',
    startDate: event.startDate ?? today,
    endDate: event.endDate ?? today,
    timeZone: event.timeZone,
    venue: event.venue ?? '',
    location: event.location ?? '',
    latitude: event.latitude?.toString() ?? '',
    longitude: event.longitude?.toString() ?? '',
    countryCode: event.countryCode ?? '',
    regionName: event.regionName ?? '',
    regionCode: event.regionCode ?? '',
    county: event.county ?? '',
    locality: event.locality ?? '',
    geocoded: event.geocoded ?? false,
    trackingMethod: event.trackingMethod ?? '',
    status: event.status ?? 'draft',
    visibility: event.visibility ?? 'public',
    visibleGroupId: event.visibleGroup?.id ?? '',
    ownerGroupId: '',
    publicListing: event.publicListing ?? true,
  };
}
