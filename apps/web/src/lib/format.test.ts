import { describe, expect, it } from 'vitest';
import { formatOpenHours, formatEventDates } from './format.ts';

describe('event dates and times (TR-2.11)', () => {
  it('FR-4.4 formats one-day and multi-day events', () => {
    expect(formatEventDates('2027-06-14', '2027-06-14')).toBe('Mon 14 Jun 2027');
    expect(formatEventDates('2027-06-14', '2027-06-15')).toBe('Mon 14 – Tue 15 Jun 2027');
    expect(formatEventDates('2027-06-30', '2027-07-01')).toBe('Wed 30 Jun – Thu 1 Jul 2027');
    expect(formatEventDates('2027-12-31', '2028-01-01')).toBe('Fri 31 Dec 2027 – Sat 1 Jan 2028');
  });

  it('shows station hours in the event’s time zone, with the closing day when it differs', () => {
    expect(formatOpenHours('2027-06-14T13:00:00Z', '2027-06-15T07:00:00Z', 'America/Denver')).toBe(
      'Mon 14 Jun 07:00 – Tue 15 Jun 01:00',
    );
  });
});
