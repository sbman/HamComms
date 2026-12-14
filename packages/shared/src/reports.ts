import { z } from 'zod';
import { optionalText } from './profile.ts';

const section = optionalText(10_000);

/**
 * An after-action report (FR-13.2): for a station the author worked, or for
 * the whole race (stationId null; race managers only, FR-13.7). At least one
 * section must be filled in.
 */
export const reportSchema = z
  .object({
    stationId: z.uuid().nullable(),
    wentWell: section,
    issues: section,
    recommendations: section,
  })
  .superRefine((r, ctx) => {
    if (!r.wentWell && !r.issues && !r.recommendations)
      ctx.addIssue({
        code: 'custom',
        path: ['wentWell'],
        message: 'Write something in at least one section.',
      });
  });

/** Changing a report: the same sections; the station can't change. */
export const reportUpdateSchema = z
  .object({ wentWell: section, issues: section, recommendations: section })
  .superRefine((r, ctx) => {
    if (!r.wentWell && !r.issues && !r.recommendations)
      ctx.addIssue({
        code: 'custom',
        path: ['wentWell'],
        message: 'Write something in at least one section.',
      });
  });

export const REPORT_SECTIONS = [
  { key: 'wentWell', label: 'What went well' },
  { key: 'issues', label: 'Issues encountered' },
  { key: 'recommendations', label: 'Recommendations' },
] as const;

/** Browse and filter reports (FR-13.6, TR-3.6). Dates are race dates, YYYY-MM-DD. */
export const reportQuerySchema = z.object({
  raceId: z.uuid().optional(),
  stationId: z.uuid().optional(),
  authorId: z.uuid().optional(),
  from: z.iso.date().optional(),
  until: z.iso.date().optional(),
  q: z.string().trim().max(200).optional(),
  page: z.coerce.number().int().min(1).default(1),
});
export const REPORT_PAGE_SIZE = 20;

export interface ReportSummary {
  id: string;
  race: { id: string; name: string; startDate: string; timeZone: string };
  /** Null for a race-level report. */
  station: { id: string | null; label: string } | null;
  author: { id: string; fullName: string; callsign: string | null } | null;
  submittedAt: string;
  updatedAt: string;
  /** The start of the first filled-in section. */
  excerpt: string;
  attachmentCount: number;
}

export interface ReportFile {
  id: string;
  name: string;
  contentType: string;
  sizeBytes: number;
}

export interface ReportDetail extends ReportSummary {
  wentWell: string | null;
  issues: string | null;
  recommendations: string | null;
  files: ReportFile[];
  /** The author may still change it (FR-13.4). */
  canEdit: boolean;
  editableUntil: string;
}

export interface ReportList {
  reports: ReportSummary[];
  total: number;
  page: number;
  pageSize: number;
}

/** What the viewer can report on for one race (FR-13.1, FR-13.3, FR-13.7). */
export interface ReportOptions {
  /** Why nothing can be reported yet, if so. */
  reason: string | null;
  stations: { id: string; number: number; name: string; reportId: string | null }[];
  /** Race managers may write one race-level report. */
  raceLevel: { allowed: boolean; reportId: string | null };
}

// ---- Participation history (FR-14) ----

export const ATTENDANCE = ['worked', 'no_show'] as const;
export type Attendance = (typeof ATTENDANCE)[number];
export const ATTENDANCE_LABELS: Record<Attendance, string> = {
  worked: 'Worked',
  no_show: 'No-show',
};

/** FR-14.4: mark an assignment after the race; null clears the mark. */
export const attendanceSchema = z.object({ attendance: z.enum(ATTENDANCE).nullable() });

/** FR-14.4: an Administrator records a past race worked before RaceOrg. */
export const historyEntrySchema = z.object({
  raceName: z.string().trim().min(1, { error: 'Enter the race name.' }).max(200),
  raceDate: z.iso.date({ error: 'Enter the race date.' }),
  stationName: optionalText(200),
  notes: optionalText(1000),
});

export interface HistoryEntry {
  id: string;
  /** From an assignment in a completed race, or added by an Administrator. */
  source: 'assignment' | 'manual';
  raceId: string | null;
  raceName: string;
  raceDate: string;
  stationName: string | null;
  /** For assignments: the shift, UTC ISO. */
  startsAt: string | null;
  endsAt: string | null;
  timeZone: string | null;
  attendance: Attendance | null;
  notes: string | null;
}
