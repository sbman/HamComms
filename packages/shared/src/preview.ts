import { z } from 'zod';

/** Roles an Administrator can preview (FR-1.13). */
export const PREVIEW_ROLES = ['operator', 'coordinator', 'organizer', 'admin'] as const;
export type PreviewRole = (typeof PREVIEW_ROLES)[number];

/** Live data, or the built-in sample data. */
export const PREVIEW_DATA = ['live', 'sample'] as const;
export type PreviewData = (typeof PREVIEW_DATA)[number];

export const PREVIEW_ROLE_LABELS: Record<PreviewRole, string> = {
  operator: 'Operator',
  coordinator: 'Race Coordinator',
  organizer: 'Race Organizer',
  admin: 'Administrator',
};

export const PREVIEW_DATA_LABELS: Record<PreviewData, string> = {
  live: 'Live data',
  sample: 'Sample data',
};

/** Roles scoped to one race need a race when previewing live data. */
export const previewNeedsRace = (role: PreviewRole, data: PreviewData) =>
  data === 'live' && (role === 'coordinator' || role === 'organizer');

export const previewStartSchema = z
  .object({
    role: z.enum(PREVIEW_ROLES),
    data: z.enum(PREVIEW_DATA),
    raceId: z.uuid().nullish(),
  })
  .superRefine((value, ctx) => {
    if (previewNeedsRace(value.role, value.data) && !value.raceId) {
      ctx.addIssue({ code: 'custom', path: ['raceId'], message: 'Choose a race.' });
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
  /** The race a Coordinator or Organizer preview is for. */
  raceId: string | null;
  raceName: string | null;
  /** The Administrator who started the preview. */
  administrator: { fullName: string; callsign: string | null };
}

export interface PreviewOptions {
  /** Races available for a live Coordinator or Organizer preview. */
  races: { id: string; name: string; startDate: string }[];
  sampleAvailable: boolean;
}
