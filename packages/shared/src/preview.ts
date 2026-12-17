import { z } from 'zod';

/** Roles an Administrator can preview (FR-1.13). */
export const PREVIEW_ROLES = [
  'operator',
  'coordinator',
  'organizer',
  'eventadmin',
  'admin',
] as const;
export type PreviewRole = (typeof PREVIEW_ROLES)[number];

/** Live data, or the built-in sample data. */
export const PREVIEW_DATA = ['live', 'sample'] as const;
export type PreviewData = (typeof PREVIEW_DATA)[number];

export const PREVIEW_ROLE_LABELS: Record<PreviewRole, string> = {
  operator: 'Operator',
  coordinator: 'Event Coordinator',
  organizer: 'Event Organizer',
  eventadmin: 'Event Administrator',
  admin: 'Administrator',
};

export const PREVIEW_DATA_LABELS: Record<PreviewData, string> = {
  live: 'Live data',
  sample: 'Sample data',
};

/** Roles scoped to one event need an event when previewing live data. */
export const previewNeedsEvent = (role: PreviewRole, data: PreviewData) =>
  data === 'live' && (role === 'coordinator' || role === 'organizer');

export const previewStartSchema = z
  .object({
    role: z.enum(PREVIEW_ROLES),
    data: z.enum(PREVIEW_DATA),
    eventId: z.uuid().nullish(),
  })
  .superRefine((value, ctx) => {
    if (previewNeedsEvent(value.role, value.data) && !value.eventId) {
      ctx.addIssue({ code: 'custom', path: ['eventId'], message: 'Choose an event.' });
    }
    if (value.role === 'admin' && value.data === 'live') {
      ctx.addIssue({
        code: 'custom',
        path: ['data'],
        message: 'You are already an Administrator: preview this role with sample data.',
      });
    }
  });
export type PreviewStart = z.infer<typeof previewStartSchema>;

/** The preview in progress, part of the session user while previewing. */
export interface PreviewInfo {
  role: PreviewRole;
  data: PreviewData;
  /** The event a Coordinator or Organizer preview is for. */
  eventId: string | null;
  eventName: string | null;
  /** The Administrator who started the preview. */
  administrator: { fullName: string; callsign: string | null };
}

export interface PreviewOptions {
  /** Events available for a live Coordinator or Organizer preview. */
  events: { id: string; name: string; startDate: string }[];
  sampleAvailable: boolean;
}
