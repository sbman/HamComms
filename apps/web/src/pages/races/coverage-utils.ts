import { staffingLevel, type StaffedStation, type StaffingLevel } from '@raceorg/shared';
import { formatTime } from '../../lib/format.ts';

export const stationLabel = (s: { number: number; name: string }) =>
  `${String(s.number).padStart(2, '0')} ${s.name}`;

export const levelOf = (s: StaffedStation): StaffingLevel =>
  staffingLevel(s.assignments.length, s.slots);

export const LEVEL_WORDS: Record<StaffingLevel, string> = {
  staffed: 'staffed',
  short: 'short',
  unstaffed: 'unstaffed',
};

/** "02 Ridge Top, 07:00–14:00, 1 of 2, short 1": the station in words. */
export function stationSummary(s: StaffedStation, timeZone: string) {
  const level = levelOf(s);
  const missing = s.slots - s.assignments.length;
  return `${stationLabel(s)}, ${formatTime(s.opensAt, timeZone)}–${formatTime(s.closesAt, timeZone)}, ${s.assignments.length} of ${s.slots}, ${LEVEL_WORDS[level]}${level === 'short' ? ` ${missing}` : ''}`;
}
