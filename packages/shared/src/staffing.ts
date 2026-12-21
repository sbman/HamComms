import { z } from 'zod';
import type { EventFrequency } from './frequencies.ts';
import type { Attendance } from './reports.ts';
import type { GearIconName } from './profile.ts';
import type { Availability, RequestStatus } from './requests.ts';
import type { EventStatus, Station } from './events.ts';
import { isLocalDateTime } from './time.ts';

const shiftTime = z
  .string()
  .refine(isLocalDateTime, { error: 'Enter a date and time.' })
  .nullable()
  .default(null);

/**
 * The hours of an assignment, in event time. Both null means "work out the
 * hours": the station's window, cut down to the operator's stated availability.
 */
const shiftFields = {
  startsAt: shiftTime,
  endsAt: shiftTime,
  /** Set after the event manager has seen the warnings (FR-11.4). */
  confirmWarnings: z.boolean().default(false),
};
const shiftRule = (v: { startsAt: string | null; endsAt: string | null }, ctx: z.RefinementCtx) => {
  if ((v.startsAt === null) !== (v.endsAt === null))
    ctx.addIssue({ code: 'custom', path: ['endsAt'], message: 'Enter both times, or neither.' });
  else if (v.startsAt && v.endsAt && v.endsAt <= v.startsAt)
    ctx.addIssue({ code: 'custom', path: ['endsAt'], message: 'The end must be after the start.' });
};

/** Assign an operator to a station, for all or part of its window (FR-11.2). */
/** A member (`userId`) or a helper who isn't on HamComms (`helperId`, FR-11.10): exactly one. */
export const assignSchema = z
  .object({
    stationId: z.uuid(),
    userId: z.uuid().optional(),
    helperId: z.uuid().optional(),
    ...shiftFields,
  })
  .superRefine(shiftRule)
  .refine((v) => !!v.userId !== !!v.helperId, {
    path: ['userId'],
    error: 'Choose one person to assign.',
  });

/** Move an assignment to another station, or change its hours (FR-11.2). */
export const updateAssignmentSchema = z
  .object({ stationId: z.uuid(), ...shiftFields })
  .superRefine(shiftRule);

/** An event manager's decision on a request: not needed, or back to pending (FR-10.8). */
export const requestDecisionSchema = z.object({
  status: z.enum(['not_assigned', 'pending']),
});

/** An email to an event's operators (FR-11.7). */
export const eventMessageSchema = z.object({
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
  assigned: 'Everyone assigned to this event',
  requested: 'Everyone who requested this event',
} as const;

/** Why assigning someone to a station may be a mistake (FR-11.4). */
export type AssignmentWarningKind =
  'overlap' | 'outside_availability' | 'not_available' | 'withdrawn';
export interface AssignmentWarning {
  kind: AssignmentWarningKind;
  message: string;
}

/** A person as event managers see them, with full contact details (FR-7.7). */
export interface StaffMember {
  /** Null for a helper who isn't on HamComms (FR-11.10). */
  userId: string | null;
  fullName: string;
  callsign: string | null;
  /** Present only when the viewer may see them (TR-5.11). */
  phone: string | null;
  email: string | null;
}

export interface StaffAssignment extends StaffMember {
  id: string;
  /**
   * FR-11.11: a helper who isn't on HamComms. Their notes and gear are given
   * only to the event's managers and the helper's group's members (null otherwise).
   */
  helper: { id: string; notes: string | null; gear: string[] | null } | null;
  /** Marked after the event (FR-14.4); null until then. */
  attendance: Attendance | null;
  /** The hours they work (UTC ISO), within the station's window. */
  startsAt: string;
  endsAt: string;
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

/** A request as event managers review it (FR-11.1). */
export interface RequestReview extends StaffMember {
  /** Always a member. */
  userId: string;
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
  /** Stations they're assigned to in this event. */
  assignedStationIds: string[];
}

/** Everything the coverage screen needs (FR-11.1–11.3, FR-6.4). */
export interface Staffing {
  stations: StaffedStation[];
  /** Only for event managers; Event Organizers see staffing, not requests. */
  requests: RequestReview[] | null;
  canManage: boolean;
}

/** Someone who could be assigned to a station, with what the manager should know (FR-11.2, FR-11.4, FR-6.5). */
export interface AssignmentCandidate extends StaffMember {
  /** Always a member. */
  userId: string;
  /** Their request for this event, if any. */
  request: {
    id: string;
    status: RequestStatus;
    availability: Availability;
    /** 1-based preference for this station, or null. */
    rank: number | null;
    anyStation: boolean;
  } | null;
  warnings: AssignmentWarning[];
  /**
   * The hours they'd work if assigned now: the hours asked about, cut down to
   * their stated availability (UTC ISO). Null when their availability doesn't
   * overlap those hours.
   */
  suggested: Shift | null;
  /** Required gear categories for this station that they offered (FR-6.5). */
  gearMatches: string[];
  /** Already assigned to this station. */
  assignedHere: boolean;
}

/** One of the signed-in operator's assignments (FR-11.5). */
export interface MyAssignment {
  id: string;
  event: {
    id: string;
    name: string;
    startDate: string;
    endDate: string;
    timeZone: string;
    status: EventStatus;
  };
  station: Station;
  /** Your hours (UTC ISO), within the station's window. */
  startsAt: string;
  endsAt: string;
  /** How many operators are assigned to the station, including you. */
  filled: number;
}

/** The event team: who is at which station (FR-10.3). */
export interface EventTeam {
  stations: {
    id: string;
    number: number;
    name: string;
    opensAt: string;
    closesAt: string;
    slots: number;
    members: (StaffMember &
      Shift &
      Pick<StaffAssignment, 'helper'> & { assignmentId: string; attendance: Attendance | null })[];
  }[];
}

// ---- Coverage arithmetic (Style Guide §7.1), shared so it can be tested once. ----
//
// Operators can work part of a station's window (a shift). A station is fully
// staffed when, at every moment it is open, at least `slots` shifts cover it.

export type StaffingLevel = 'staffed' | 'short' | 'unstaffed';

/** A shift: UTC ISO instants. */
export interface Shift {
  startsAt: string;
  endsAt: string;
}

/** What coverage needs to know about a station. */
export interface StationCover {
  opensAt: string;
  closesAt: string;
  slots: number;
  shifts: Shift[];
}

/** A stretch of a station's window with the same number of operators on duty. */
export interface Segment {
  from: number;
  until: number;
  onDuty: number;
}

const HOUR = 3_600_000;

/** Whether a station is open at an instant (open inclusive, close exclusive). */
export const isOpenAt = (s: Pick<StationCover, 'opensAt' | 'closesAt'>, at: number) =>
  Date.parse(s.opensAt) <= at && at < Date.parse(s.closesAt);

const span = (shift: Shift) => [Date.parse(shift.startsAt), Date.parse(shift.endsAt)] as const;

/** How many shifts cover an instant. */
function concurrency(shifts: Shift[], at: number) {
  return shifts.filter((shift) => {
    const [from, until] = span(shift);
    return from <= at && at < until;
  }).length;
}

/**
 * The station's window cut into stretches with the same number on duty
 * (capped at `slots`), first to last.
 */
export function stationSegments(s: StationCover): Segment[] {
  const open = Date.parse(s.opensAt);
  const close = Date.parse(s.closesAt);
  const cuts = new Set([open, close]);
  for (const shift of s.shifts) for (const t of span(shift)) if (t > open && t < close) cuts.add(t);
  const times = [...cuts].sort((a, b) => a - b);
  const segments: Segment[] = [];
  for (let i = 0; i < times.length - 1; i++) {
    const from = times[i]!;
    const until = times[i + 1]!;
    const onDuty = Math.min(s.slots, concurrency(s.shifts, from));
    const last = segments.at(-1);
    if (last && last.onDuty === onDuty) last.until = until;
    else segments.push({ from, until, onDuty });
  }
  return segments;
}

/** FR-11.3: the times a station still needs operators, and how many. */
export function stationGaps(s: StationCover) {
  return stationSegments(s)
    .filter((seg) => seg.onDuty < s.slots)
    .map((seg) => ({ from: seg.from, until: seg.until, missing: s.slots - seg.onDuty }));
}

/** FR-11.3: fully staffed for its whole window, partly staffed, or nobody at all. */
export function stationLevel(s: StationCover): StaffingLevel {
  const segments = stationSegments(s);
  if (segments.every((seg) => seg.onDuty >= s.slots)) return 'staffed';
  return segments.every((seg) => seg.onDuty === 0) ? 'unstaffed' : 'short';
}

/** Operators on duty at a station at an instant (0 when it's closed), capped at slots. */
export function onDutyAt(s: StationCover, at: number) {
  return isOpenAt(s, at) ? Math.min(s.slots, concurrency(s.shifts, at)) : 0;
}

/**
 * FR-11.15: the times within `added` when the station already has `slots` or
 * more people on duty, merged, each with the most on duty then. Empty when the
 * shift fits (the same test as `fitsCapacity`).
 */
export function fullPeriods(
  existing: { start: number; end: number }[],
  added: { start: number; end: number },
  slots: number,
): { start: number; end: number; onDuty: number }[] {
  const cuts = new Set([added.start, added.end]);
  for (const e of existing)
    for (const t of [e.start, e.end]) if (t > added.start && t < added.end) cuts.add(t);
  const times = [...cuts].sort((a, b) => a - b);
  const out: { start: number; end: number; onDuty: number }[] = [];
  for (let i = 0; i < times.length - 1; i++) {
    const [start, end] = [times[i]!, times[i + 1]!];
    const onDuty = existing.filter((e) => e.start <= start && start < e.end).length;
    if (onDuty < slots) continue;
    const last = out.at(-1);
    if (last && last.end === start)
      Object.assign(last, { end, onDuty: Math.max(last.onDuty, onDuty) });
    else out.push({ start, end, onDuty });
  }
  return out;
}

/**
 * TR-4.6 with shifts: whether one more shift fits without more than `slots`
 * operators on duty at any moment.
 */
export function fitsCapacity(
  existing: { start: number; end: number }[],
  added: { start: number; end: number },
  slots: number,
) {
  const cuts = new Set([added.start]);
  for (const e of existing)
    for (const t of [e.start, e.end]) if (t > added.start && t < added.end) cuts.add(t);
  return [...cuts].every(
    (t) => existing.filter((e) => e.start <= t && t < e.end).length + 1 <= slots,
  );
}

/**
 * The scope's time axis: from an hour before the first opening to an hour after
 * the last closing (Style Guide §7.1). `alignedStart` is the first opening
 * rounded down to the hour, in milliseconds; callers pass it already aligned
 * to the event's local hour.
 */
export function coverageAxis(
  stations: Pick<StationCover, 'opensAt' | 'closesAt'>[],
  alignedStart: number,
) {
  const lastClose = Math.max(...stations.map((s) => Date.parse(s.closesAt)));
  const start = alignedStart - HOUR;
  const hours = Math.ceil((lastClose - alignedStart) / HOUR) + 1;
  return { start, end: start + (hours + 1) * HOUR, hours: hours + 1 };
}

/**
 * Operators needed and on duty in each hour of the axis (Style Guide §7.1
 * scope). A station counts as needed for any hour it is open; its on-duty
 * figure is the fewest on duty during the part of the hour it is open, so a
 * gap anywhere in the hour shows.
 */
export function hourlyCoverage(stations: StationCover[], axisStart: number, hours: number) {
  return Array.from({ length: hours }, (_, i) => {
    const from = axisStart + i * HOUR;
    const until = from + HOUR;
    let needed = 0;
    let onDuty = 0;
    for (const s of stations) {
      const segments = stationSegments(s).filter((seg) => seg.from < until && seg.until > from);
      if (segments.length === 0) continue;
      needed += s.slots;
      onDuty += Math.min(...segments.map((seg) => seg.onDuty));
    }
    return { from, needed, onDuty };
  });
}

/**
 * An event's schedule (FR-12.1–12.3): every station with who works it and when,
 * plus the event's contacts, Coordinators, tracking method and frequencies.
 * Contact details follow the viewer's rights (FR-12.2).
 */
export interface EventSchedule {
  event: {
    id: string;
    name: string;
    startDate: string;
    endDate: string;
    timeZone: string;
    venue: string | null;
    trackingMethod: string | null;
    status: EventStatus;
  };
  contacts: {
    id: string;
    name: string;
    phone: string | null;
    email: string | null;
    notes: string | null;
  }[];
  coordinators: {
    id: string;
    fullName: string;
    callsign: string | null;
    email?: string;
    mobilePhone?: string | null;
  }[];
  frequencies: EventFrequency[];
  stations: {
    id: string;
    number: number;
    name: string;
    location: string | null;
    latitude: number | null;
    longitude: number | null;
    opensAt: string;
    closesAt: string;
    slots: number;
    notes: string | null;
    isNetControl: boolean;
    operators: (StaffMember & Shift & Pick<StaffAssignment, 'helper'>)[];
    /** Required gear against what was offered; event managers only (FR-12.7). */
    gear: GearCoverage[] | null;
  }[];
  /** When the schedule was produced (UTC ISO). */
  generatedAt: string;
}
