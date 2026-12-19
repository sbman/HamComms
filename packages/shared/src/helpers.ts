import { z } from 'zod';
import { callsignSchema, fullNameSchema } from './auth.ts';
import { optionalPhone, optionalText } from './profile.ts';
import type { AssignmentWarning } from './staffing.ts';

/** Gear a helper brings (FR-11.8), like an operator's gear item (FR-8.2). */
export const helperGearSchema = z.object({
  categoryId: z.uuid({ error: 'Choose a kind of gear.' }),
  description: optionalText(100),
  quantity: z.coerce.number().int().min(1).max(99),
});

/** A helper who isn't on HamComms, as a Group Manager enters them (FR-11.8). */
export const helperSchema = z.object({
  fullName: fullNameSchema,
  /** Empty for none. */
  callsign: z.union([callsignSchema, z.literal('')]).optional(),
  mobilePhone: optionalPhone,
  notes: optionalText(1000),
  gear: z.array(helperGearSchema).max(20).default([]),
});
export type HelperInput = z.input<typeof helperSchema>;

export interface HelperGearView {
  categoryId: string;
  categoryName: string;
  description: string | null;
  quantity: number;
}

/** A group's helper (FR-11.8, FR-11.9). */
export interface HelperView {
  id: string;
  fullName: string;
  callsign: string | null;
  mobilePhone: string | null;
  notes: string | null;
  gear: HelperGearView[];
}

/** FR-14.7: a new member who may be one of the group's helpers, for its Group Managers. */
export interface HelperMatchView {
  id: string;
  helper: { id: string; fullName: string; callsign: string | null };
  member: { id: string; fullName: string; callsign: string | null };
  createdAt: string;
}

/** A helper who could work a station (FR-11.10). */
export interface HelperCandidate {
  helperId: string;
  fullName: string;
  callsign: string | null;
  groupName: string | null;
  warnings: AssignmentWarning[];
  /** Station gear categories the helper brings. */
  gearMatches: string[];
  assignedHere: boolean;
}

/** One assignment in a helper's history (FR-11.12). */
export interface HelperHistoryEntry {
  assignmentId: string;
  eventId: string;
  eventName: string;
  eventDate: string;
  stationName: string;
  attendance: 'worked' | 'no_show' | null;
}
