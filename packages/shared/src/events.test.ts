import { describe, expect, it } from 'vitest';
import { nextStationNumber, eventSchema, stationSchema } from './events.ts';
import { isValidTimeZone, utcToZoned, zonedToUtc } from './time.ts';

describe('event-local times (TR-2.11, TR-4.3)', () => {
  it('converts a wall-clock time in the event time zone to UTC and back', () => {
    // Denver is UTC−6 in summer and UTC−7 in winter.
    expect(zonedToUtc('2027-06-14T06:30', 'America/Denver').toISOString()).toBe(
      '2027-06-14T12:30:00.000Z',
    );
    expect(zonedToUtc('2027-01-10T06:30', 'America/Denver').toISOString()).toBe(
      '2027-01-10T13:30:00.000Z',
    );
    expect(utcToZoned('2027-06-14T12:30:00.000Z', 'America/Denver')).toBe('2027-06-14T06:30');
    expect(utcToZoned('2027-06-14T12:30:00.000Z', 'Pacific/Auckland')).toBe('2027-06-15T00:30');
  });

  it('handles daylight-saving changes', () => {
    // 02:30 doesn't exist on 2027-03-14 in Denver; it moves forward to 03:30 MDT.
    expect(zonedToUtc('2027-03-14T02:30', 'America/Denver').toISOString()).toBe(
      '2027-03-14T09:30:00.000Z',
    );
    // 01:30 happens twice on 2027-11-07; the first (MDT) is used.
    expect(zonedToUtc('2027-11-07T01:30', 'America/Denver').toISOString()).toBe(
      '2027-11-07T07:30:00.000Z',
    );
  });

  it('recognizes IANA time zone names', () => {
    expect(isValidTimeZone('Europe/London')).toBe(true);
    expect(isValidTimeZone('UTC')).toBe(true);
    expect(isValidTimeZone('Mars/Olympus_Mons')).toBe(false);
    expect(isValidTimeZone('EST')).toBe(false);
  });
});

const station = {
  number: 3,
  name: 'Ridge Top',
  location: null,
  latitude: null,
  longitude: null,
  opensAt: '2027-06-14T06:00',
  closesAt: '2027-06-14T14:00',
  slots: 2,
  notes: null,
  isNetControl: false,
  requiredGear: [],
};

describe('station numbers', () => {
  it('starts at 00 and takes the lowest free number', () => {
    expect(nextStationNumber([])).toBe(0);
    expect(nextStationNumber([{ number: 0 }, { number: 1 }])).toBe(2);
    expect(nextStationNumber([{ number: 0 }, { number: 2 }])).toBe(1);
    expect(nextStationNumber([{ number: 1 }])).toBe(0);
  });
});

describe('station rules', () => {
  it('FR-5.4 rejects a station that closes before it opens', () => {
    const result = stationSchema.safeParse({ ...station, closesAt: '2027-06-14T05:00' });
    expect(result.error?.issues[0]?.path).toEqual(['closesAt']);
  });

  it('accepts a station open overnight on a multi-day event (FR-4.4)', () => {
    expect(stationSchema.safeParse({ ...station, closesAt: '2027-06-15T04:00' }).success).toBe(
      true,
    );
  });

  it('FR-5.2 needs both coordinates or neither', () => {
    const result = stationSchema.safeParse({ ...station, latitude: 39.5 });
    expect(result.error?.issues[0]?.path).toEqual(['longitude']);
  });
});

describe('event rules', () => {
  const event = {
    name: 'Ridgeline 100K',
    startDate: '2027-06-14',
    endDate: '2027-06-15',
    timeZone: 'America/Denver',
    venue: '',
    trackingMethod: '',
    status: 'planned',
    eventTypeId: '0198a000-0000-7000-8000-0000000000f1',
  };

  it('FR-4.4 allows multi-day events but not ones that end before they start', () => {
    expect(eventSchema.safeParse(event).success).toBe(true);
    expect(
      eventSchema.safeParse({ ...event, endDate: '2027-06-13' }).error?.issues[0]?.path,
    ).toEqual(['endDate']);
  });

  it('rejects an unknown time zone', () => {
    expect(eventSchema.safeParse({ ...event, timeZone: 'Nowhere/Land' }).success).toBe(false);
  });

  it('FR-4.13 FR-4.18 needs a kind of event; defaults to Public with no place', () => {
    const { eventTypeId: _, ...withoutType } = event;
    expect(eventSchema.safeParse(withoutType).error?.issues[0]?.path).toEqual(['eventTypeId']);
    expect(eventSchema.parse(event)).toMatchObject({
      visibility: 'public',
      publicListing: true,
      location: null,
      latitude: null,
      countryCode: null,
      geocoded: false,
    });
  });

  it('FR-4.14 upper-cases region codes and needs a whole map point', () => {
    expect(eventSchema.parse({ ...event, countryCode: 'us', regionCode: 'us-co' })).toMatchObject({
      countryCode: 'US',
      regionCode: 'US-CO',
    });
    expect(eventSchema.safeParse({ ...event, latitude: 39.5 }).error?.issues[0]?.path).toEqual([
      'longitude',
    ]);
  });
});
