import { eventFieldsSchema, eventRules, type EventDetail } from '@hamcomms/shared';
import { z } from 'zod';

/** Empty text means "not given"; anything else must be a number. */
const optionalNumber = (schema: typeof eventFieldsSchema.shape.latitude) =>
  z
    .string()
    .trim()
    .transform((v) => (v === '' ? null : Number(v)))
    .pipe(schema.unwrap());

// The form keeps the map point as typed text.
export const eventFormSchema = eventFieldsSchema
  .extend({
    latitude: optionalNumber(eventFieldsSchema.shape.latitude),
    longitude: optionalNumber(eventFieldsSchema.shape.longitude),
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
    publicListing: event.publicListing ?? true,
  };
}
