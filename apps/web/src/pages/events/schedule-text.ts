import {
  describeTone,
  formatMhz,
  formatOffset,
  FREQUENCY_KIND_LABELS,
  FREQUENCY_MODE_LABELS,
  FREQUENCY_PRIORITY_LABELS,
  stationGaps,
  type EventFrequency,
  type EventSchedule,
} from '@hamcomms/shared';
import { formatTime } from '../../lib/format.ts';

// Plain-text pieces shared by the schedule page and its PDF.

export type ScheduleStation = EventSchedule['stations'][number];

export const stationTitle = (s: { number: number; name: string }) =>
  `${String(s.number).padStart(2, '0')} ${s.name}`;

/** "07:00–14:00" in event time. */
export const hours = (from: string, until: string, timeZone: string) =>
  `${formatTime(from, timeZone)}–${formatTime(until, timeZone)}`;

/** The times a station has nobody (or not enough) on the schedule. */
export function scheduleGaps(s: ScheduleStation, timeZone: string) {
  return stationGaps({ ...s, shifts: s.operators }).map((g) => ({
    text: hours(new Date(g.from).toISOString(), new Date(g.until).toISOString(), timeZone),
    missing: g.missing,
  }));
}

/** "147.240 MHz +0.600 (TX 147.840) · PL 100.0 · FM". */
export function frequencyLine(f: EventFrequency) {
  const parts = [`${formatMhz(f.frequencyHz)} MHz`];
  if (f.offsetHz !== null)
    parts[0] += ` ${formatOffset(f.offsetHz)} (TX ${formatMhz(f.frequencyHz + f.offsetHz)})`;
  const tone = describeTone(f);
  if (tone) parts.push(tone);
  parts.push(FREQUENCY_MODE_LABELS[f.mode]);
  if (f.callsign) parts.push(f.callsign);
  return parts.join(' · ');
}

export const frequencyLabel = (f: EventFrequency) =>
  `${FREQUENCY_PRIORITY_LABELS[f.priority]}${f.name ? `: ${f.name}` : ''} (${FREQUENCY_KIND_LABELS[f.kind]})`;
