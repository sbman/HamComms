import { z } from 'zod';
import type { GearIconName } from './profile.ts';
import type { Availability, RequestStatus } from './requests.ts';
import type { RaceStatus, Station } from './races.ts';

/** Assign an operator to a station (FR-11.2). */
export const assignSchema = z.object({
  stationId: z.uuid(),
  userId: z.uuid(),
  /** Set after the race manager has seen the warnings (FR-11.4). */
  confirmWarnings: z.boolean().default(false),
});

/** Move an assignment to another station (FR-11.2). */
export const moveAssignmentSchema = z.object({
  stationId: z.uuid(),
  confirmWarnings: z.boolean().default(false),
});

/** A race manager's decision on a request: not needed, or back to pending (FR-10.8). */
export const requestDecisionSchema = z.object({
  status: z.enum(['not_assigned', 'pending']),
});

/** An email to a race's operators (FR-11.7). */
export const raceMessageSchema = z.object({
  audience: z.enum(['assigned', 'requested'], { error: 'Choose who gets the message.' }),
  subject: z
    .string()
    .trim()
    .min(1, { error: 'Enter a subject.' })
    .max(150, { error: 'Use at most 150 characters.' }),
  body: z
    .string()
    .trim()
    .min(1, { error: 'Enter a message.' })
    .max(5000, { error: 'Use at most 5,000 characters.' }),
});
export const MESSAGE_AUDIENCE_LABELS = {
  assigned: 'Everyone assigned to this race',
  requested: 'Everyone who requested this race',
} as const;

/** Why assigning someone to a station may be a mistake (FR-11.4). */
export type AssignmentWarningKind =
  'overlap' | 'outside_availability' | 'not_available' | 'withdrawn';
export interface AssignmentWarning {
  kind: AssignmentWarningKind;
  message: string;
}

/** A person as race managers see them, with full contact details (FR-7.7). */
export interface StaffMember {
  userId: string;
  fullName: string;
  callsign: string | null;
  /** Present only when the viewer may see them (TR-5.11). */
  phone: string | null;
  email: string | null;
}

export interface StaffAssignment extends StaffMember {
  id: string;
}

/** Required gear for a station against what its assigned operators offered (FR-6.4). */
export interface GearCoverage {
  categoryId: string;
  categoryName: string;
  icon: GearIconName | null;
  required: number;
  offered: number;
}

export interface StaffedStation extends Station {
  assignments: StaffAssignment[];
  gearCoverage: GearCoverage[];
}

/** A request as race managers review it (FR-11.1). */
export interface RequestReview extends StaffMember {
  id: string;
  availability: Availability;
  status: RequestStatus;
  availableFrom: string | null;
  availableUntil: string | null;
  stations: { id: string; number: number; name: string }[];
  anyStation: boolean;
  gear: {
    id: string;
    description: string;
    categoryId: string;
    icon: GearIconName | null;
    quantity: number;
  }[];
  notes: string | null;
  updatedAt: string;
  /** Stations they're assigned to in this race. */
  assignedStationIds: string[];
}

/** Everything the coverage screen needs (FR-11.1–11.3, FR-6.4). */
export interface Staffing {
  stations: StaffedStation[];
  /** Only for race managers; Race Organizers see staffing, not requests. */
  requests: RequestReview[] | null;
  canManage: boolean;
}

/** Someone who could be assigned to a station, with what the manager should know (FR-11.2, FR-11.4, FR-6.5). */
export interface AssignmentCandidate extends StaffMember {
  /** Their request for this race, if any. */
  request: {
    id: string;
    status: RequestStatus;
    availability: Availability;
    /** 1-based preference for this station, or null. */
    rank: number | null;
    anyStation: boolean;
  } | null;
  warnings: AssignmentWarning[];
  /** Required gear categories for this station that they offered (FR-6.5). */
  gearMatches: string[];
  /** Already assigned to this station. */
  assignedHere: boolean;
}

/** One of the signed-in operator's assignments (FR-11.5). */
export interface MyAssignment {
  id: string;
  race: {
    id: string;
    name: string;
    startDate: string;
    endDate: string;
    timeZone: string;
    status: RaceStatus;
  };
  station: Station;
  /** How many operators are assigned to the station, including this one. */
  filled: number;
}

/** The race team: who is at which station (FR-10.3). */
export interface RaceTeam {
  stations: {
    id: string;
    number: number;
    name: string;
    opensAt: string;
    closesAt: string;
    slots: number;
    members: StaffMember[];
  }[];
}

// ---- Coverage arithmetic (Style Guide §7.1), shared so it can be tested once. ----

export type StaffingLevel = 'staffed' | 'short' | 'unstaffed';

/** FR-11.3: fully staffed, short, or nobody yet. */
export function staffingLevel(filled: number, slots: number): StaffingLevel {
  if (filled >= slots) return 'staffed';
  return filled === 0 ? 'unstaffed' : 'short';
}

interface Window {
  opensAt: string;
  closesAt: string;
  slots: number;
  filled: number;
}

const HOUR = 3_600_000;

/** Whether a station is open at an instant (open inclusive, close exclusive). */
export const isOpenAt = (s: Pick<Window, 'opensAt' | 'closesAt'>, at: number) =>
  Date.parse(s.opensAt) <= at && at < Date.parse(s.closesAt);

/**
 * The scope's time axis: from an hour before the first opening to an hour after
 * the last closing (Style Guide §7.1). `alignedStart` is the first opening
 * rounded down to the hour, in milliseconds; callers pass it already aligned
 * to the race's local hour.
 */
export function coverageAxis(
  stations: Pick<Window, 'opensAt' | 'closesAt'>[],
  alignedStart: number,
) {
  const lastClose = Math.max(...stations.map((s) => Date.parse(s.closesAt)));
  const start = alignedStart - HOUR;
  const hours = Math.ceil((lastClose - alignedStart) / HOUR) + 1;
  return { start, end: start + (hours + 1) * HOUR, hours: hours + 1 };
}

/** Operators needed and on duty in each hour of the axis (Style Guide §7.1 scope). */
export function hourlyCoverage(stations: Window[], axisStart: number, hours: number) {
  return Array.from({ length: hours }, (_, i) => {
    const from = axisStart + i * HOUR;
    const until = from + HOUR;
    const open = stations.filter(
      (s) => Date.parse(s.opensAt) < until && Date.parse(s.closesAt) > from,
    );
    return {
      from,
      needed: open.reduce((n, s) => n + s.slots, 0),
      onDuty: open.reduce((n, s) => n + Math.min(s.filled, s.slots), 0),
    };
  });
}
