import { describe, expect, it } from 'vitest';
import {
  coverageAxis,
  fitsCapacity,
  hourlyCoverage,
  isOpenAt,
  onDutyAt,
  stationGaps,
  stationLevel,
} from './staffing.ts';

const iso = (hhmm: string) => `2027-06-14T${hhmm}:00.000Z`;
const at = (hhmm: string) => Date.parse(iso(hhmm));
const shift = (from: string, until: string) => ({ startsAt: iso(from), endsAt: iso(until) });
const station = (
  open: string,
  close: string,
  slots: number,
  shifts: ReturnType<typeof shift>[],
) => ({
  opensAt: iso(open),
  closesAt: iso(close),
  slots,
  shifts,
});

describe('coverage with shifts (FR-11.3)', () => {
  it('names the staffing level over the whole window', () => {
    expect(stationLevel(station('06:00', '12:00', 1, [shift('06:00', '12:00')]))).toBe('staffed');
    expect(stationLevel(station('06:00', '12:00', 1, [shift('06:00', '09:00')]))).toBe('short');
    expect(stationLevel(station('06:00', '12:00', 2, []))).toBe('unstaffed');
    // Two half shifts cover one slot.
    expect(
      stationLevel(
        station('06:00', '12:00', 1, [shift('06:00', '09:00'), shift('09:00', '12:00')]),
      ),
    ).toBe('staffed');
  });

  it('lists the times still needed and how many', () => {
    const s = station('06:00', '14:00', 2, [shift('06:00', '14:00'), shift('06:00', '10:00')]);
    expect(stationGaps(s)).toEqual([{ from: at('10:00'), until: at('14:00'), missing: 1 }]);
    expect(onDutyAt(s, at('08:00'))).toBe(2);
    expect(onDutyAt(s, at('11:00'))).toBe(1);
    expect(onDutyAt(s, at('15:00'))).toBe(0);
  });

  it('TR-4.6 lets shifts share a slot as long as they never overlap beyond it', () => {
    const existing = [{ start: at('06:00'), end: at('10:00') }];
    expect(fitsCapacity(existing, { start: at('10:00'), end: at('14:00') }, 1)).toBe(true);
    expect(fitsCapacity(existing, { start: at('09:00'), end: at('14:00') }, 1)).toBe(false);
    expect(fitsCapacity(existing, { start: at('09:00'), end: at('14:00') }, 2)).toBe(true);
  });

  it('runs the axis from an hour before the first opening to an hour after the last closing', () => {
    const axis = coverageAxis([station('06:30', '09:15', 1, [])], at('06:00'));
    expect(axis.start).toBe(at('05:00'));
    expect(axis.end).toBe(at('11:00'));
    expect(axis.hours).toBe(6);
  });

  it('counts needed and on-duty operators per hour, showing a gap within the hour', () => {
    const stations = [
      station('06:00', '08:00', 2, [shift('06:00', '08:00')]),
      station('07:30', '09:00', 1, [shift('07:30', '08:30')]),
    ];
    const hours = hourlyCoverage(stations, at('06:00'), 3);
    expect(hours.map(({ needed, onDuty }) => [needed, onDuty])).toEqual([
      [2, 1],
      [3, 2],
      [1, 0],
    ]);
  });

  it('a station is open from its opening until just before its closing', () => {
    const s = station('06:00', '08:00', 1, []);
    expect(isOpenAt(s, at('06:00'))).toBe(true);
    expect(isOpenAt(s, at('08:00'))).toBe(false);
  });
});
