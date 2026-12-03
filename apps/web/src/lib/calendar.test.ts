import { describe, expect, it } from 'vitest';
import {
  addMonths,
  firstDayOfWeek,
  isMonth,
  monthTitle,
  monthWeeks,
  weekdayNames,
} from './calendar.ts';

describe('calendar arithmetic', () => {
  it('moves across year ends', () => {
    expect(addMonths('2027-12', 1)).toBe('2028-01');
    expect(addMonths('2027-01', -1)).toBe('2026-12');
  });

  it('accepts only real months', () => {
    expect(isMonth('2027-06')).toBe(true);
    expect(isMonth('2027-13')).toBe(false);
    expect(isMonth(null)).toBe(false);
  });

  it('lays out whole weeks from the locale’s first weekday', () => {
    // June 2027 starts on a Tuesday.
    const sunday = monthWeeks('2027-06', 0);
    expect(sunday[0]![0]).toBe('2027-05-30');
    expect(sunday.at(-1)!.at(-1)).toBe('2027-07-03');
    const monday = monthWeeks('2027-06', 1);
    expect(monday[0]![0]).toBe('2027-05-31');
    expect(monday).toHaveLength(5);
  });

  it('names months and weekdays for the locale', () => {
    expect(monthTitle('2027-06', 'en-US')).toBe('June 2027');
    expect(weekdayNames(1, 'en-GB')[0]).toEqual({ short: 'Mon', long: 'Monday' });
    expect(firstDayOfWeek('en-GB')).toBe(1);
    expect(firstDayOfWeek('en-US')).toBe(0);
  });
});
