import { describe, expect, it } from 'vitest';
import { coverageAxis, hourlyCoverage, isOpenAt, staffingLevel } from './staffing.ts';

const at = (hhmm: string) => Date.parse(`2027-06-14T${hhmm}:00.000Z`);
const station = (open: string, close: string, slots: number, filled: number) => ({
  opensAt: `2027-06-14T${open}:00.000Z`,
  closesAt: `2027-06-14T${close}:00.000Z`,
  slots,
  filled,
});

describe('coverage arithmetic (FR-11.3)', () => {
  it('names the staffing level', () => {
    expect(staffingLevel(2, 2)).toBe('staffed');
    expect(staffingLevel(1, 2)).toBe('short');
    expect(staffingLevel(0, 3)).toBe('unstaffed');
  });

  it('runs the axis from an hour before the first opening to an hour after the last closing', () => {
    const axis = coverageAxis([station('06:30', '09:15', 1, 0)], at('06:00'));
    expect(axis.start).toBe(at('05:00'));
    expect(axis.end).toBe(at('11:00'));
    expect(axis.hours).toBe(6);
  });

  it('counts needed and on-duty operators per hour', () => {
    const stations = [station('06:00', '08:00', 2, 1), station('07:30', '09:00', 3, 3)];
    const hours = hourlyCoverage(stations, at('06:00'), 3);
    expect(hours.map(({ needed, onDuty }) => [needed, onDuty])).toEqual([
      [2, 1],
      [5, 4],
      [3, 3],
    ]);
  });

  it('a station is open from its opening until just before its closing', () => {
    const s = station('06:00', '08:00', 1, 0);
    expect(isOpenAt(s, at('06:00'))).toBe(true);
    expect(isOpenAt(s, at('08:00'))).toBe(false);
  });
});
