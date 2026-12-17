import {
  onDutyAt,
  stationGaps,
  stationLevel,
  stationSegments,
  type StaffedStation,
  type StaffingLevel,
  type StationCover,
} from '@hamcomms/shared';
import { formatTime } from '../../lib/format.ts';

export const stationLabel = (s: { number: number; name: string }) =>
  `${String(s.number).padStart(2, '0')} ${s.name}`;

/** A station as the coverage arithmetic sees it: its window, slots and shifts. */
export const cover = (s: StaffedStation): StationCover => ({
  opensAt: s.opensAt,
  closesAt: s.closesAt,
  slots: s.slots,
  shifts: s.assignments,
});

export const levelOf = (s: StaffedStation): StaffingLevel => stationLevel(cover(s));
export const gapsOf = (s: StaffedStation) => stationGaps(cover(s));
export const segmentsOf = (s: StaffedStation) => stationSegments(cover(s));
export const onDutyNow = (s: StaffedStation, at: number) => onDutyAt(cover(s), at);

export const LEVEL_WORDS: Record<StaffingLevel, string> = {
  staffed: 'staffed',
  short: 'short',
  unstaffed: 'unstaffed',
};

const iso = (ms: number) => new Date(ms).toISOString();

/** "14:00–22:00 (1)": the times still needed, and how many more operators. */
export function gapText(s: StaffedStation, timeZone: string) {
  return gapsOf(s)
    .map(
      (g) =>
        `${formatTime(iso(g.from), timeZone)}–${formatTime(iso(g.until), timeZone)}${s.slots > 1 ? ` (${g.missing})` : ''}`,
    )
    .join(', ');
}

/** The share of slot-hours covered, 0–1. */
export function coveredShare(stations: StaffedStation[]) {
  let needed = 0;
  let covered = 0;
  for (const s of stations)
    for (const seg of segmentsOf(s)) {
      needed += s.slots * (seg.until - seg.from);
      covered += seg.onDuty * (seg.until - seg.from);
    }
  return needed === 0 ? 1 : covered / needed;
}
