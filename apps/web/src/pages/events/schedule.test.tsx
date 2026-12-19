import type { EventDetail, EventSchedule } from '@hamcomms/shared';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { expectNoAxeViolations } from '../../test/axe.ts';
import { fakeApi, json, signedInAs, testUser } from '../../test/fake-api.ts';
import { renderApp } from '../../test/render-app.tsx';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const EVENT_ID = '0198a000-0000-7000-8000-0000000000a1';
const event = (manage: boolean): EventDetail => ({
  id: EVENT_ID,
  name: 'Ridgeline 100K',
  startDate: '2099-06-14',
  endDate: '2099-06-14',
  timeZone: 'America/Denver',
  venue: 'Ridgeline Trailhead',
  status: 'staffed',
  stationCount: 1,
  slotCount: 1,
  myRoles: [],
  myRequest: null,
  suspended: false,
  eventTypeName: 'Foot race',
  countryCode: 'US',
  regionName: 'Colorado',
  county: null,
  locality: null,
  visibility: 'public',
  ownerGroup: null,
  visibleGroup: null,
  invited: false,
  assigned: false,
  distanceKm: null,
  openPositions: 0,
  gearNeeded: [],
  trackingMethod: 'Paper logs',
  archived: false,
  owner: null,
  eventTypeId: '0198a000-0000-7000-8000-0000000000f1',
  location: null,
  latitude: null,
  longitude: null,
  regionCode: 'US-CO',
  geocoded: false,
  publicListing: true,
  reportsShared: false,
  earlierYears: [],
  suspension: null,
  transfer: null,
  contacts: [],
  coordinators: [],
  organizers: [],
  permissions: {
    manage,
    administer: false,
    linkOrganizers: false,
    archive: false,
    transfer: false,
    suspend: false,
    viewStaffing: manage,
    viewTeam: true,
  },
});

const schedule = (manage: boolean): EventSchedule => ({
  event: {
    id: EVENT_ID,
    name: 'Ridgeline 100K',
    startDate: '2099-06-14',
    endDate: '2099-06-14',
    timeZone: 'America/Denver',
    venue: 'Ridgeline Trailhead',
    trackingMethod: 'Paper logs',
    status: 'staffed',
  },
  contacts: [
    { id: 'k1', name: 'Riley Event-Director', phone: '555-0150', email: null, notes: null },
  ],
  coordinators: [
    { id: 'c1', fullName: 'Casey Coordinator', callsign: 'N1CRD', mobilePhone: '555-0100' },
  ],
  frequencies: [
    {
      id: 'f1',
      name: 'County repeater',
      priority: 'secondary',
      kind: 'repeater',
      mode: 'fm',
      frequencyHz: 147_240_000,
      offsetHz: 600_000,
      toneMode: 'tone',
      ctcss: '100.0',
      dcsCode: null,
      callsign: 'N0RPT',
      notes: null,
    },
  ],
  stations: [
    {
      id: 's1',
      number: 2,
      name: 'Ridge Top',
      location: 'Mile 18',
      latitude: null,
      longitude: null,
      opensAt: '2099-06-14T13:00:00.000Z',
      closesAt: '2099-06-14T20:00:00.000Z',
      slots: 1,
      notes: 'Bring water.',
      isNetControl: false,
      operators: [
        {
          userId: 'u1',
          helper: null,
          fullName: 'Quinn Operator',
          callsign: 'N3OPB',
          phone: '555-0102',
          email: null,
          startsAt: '2099-06-14T13:00:00.000Z',
          endsAt: '2099-06-14T17:00:00.000Z',
        },
      ],
      gear: manage
        ? [{ categoryId: 'g1', categoryName: 'Battery', icon: 'battery', required: 2, offered: 1 }]
        : null,
    },
  ],
  generatedAt: '2099-01-01T00:00:00.000Z',
});

function handlers(manage: boolean) {
  return {
    ...signedInAs(testUser()),
    [`GET /api/v1/events/${EVENT_ID}`]: json({ event: event(manage) }),
    [`GET /api/v1/events/${EVENT_ID}/schedule`]: json(schedule(manage)),
  };
}

describe('event schedule (FR-12)', () => {
  it('FR-12.1 FR-12.3 shows stations, operators and hours, contacts, tracking method and frequencies', async () => {
    fakeApi(handlers(false));
    const { container } = renderApp(`/events/${EVENT_ID}/schedule`);
    const station = within(await screen.findByRole('region', { name: '02 Ridge Top' }));
    expect(station.getByRole('cell', { name: 'Quinn Operator' })).toBeInTheDocument();
    expect(station.getByRole('cell', { name: '07:00–11:00' })).toBeInTheDocument();
    expect(station.getByText('11:00–14:00')).toBeInTheDocument(); // not staffed
    expect(screen.getByText('Paper logs')).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: 'Riley Event-Director' })).toBeInTheDocument();
    expect(
      screen.getByText(/147\.240 MHz \+0\.600 \(TX 147\.840\) · PL 100\.0 · FM · N0RPT/),
    ).toBeInTheDocument();
    // Gear coverage is for event managers.
    expect(screen.queryByRole('region', { name: 'Gear summary' })).not.toBeInTheDocument();
    await expectNoAxeViolations(container);
  });

  it('FR-12.7 event managers also get the gear summary', async () => {
    fakeApi(handlers(true));
    renderApp(`/events/${EVENT_ID}/schedule`);
    const gear = within(await screen.findByRole('region', { name: 'Gear summary' }));
    expect(gear.getByRole('cell', { name: 'Short 1' })).toBeInTheDocument();
  });

  it('FR-12.4 FR-12.6 prints, and offers CSV from the server', async () => {
    fakeApi(handlers(false));
    const print = vi.spyOn(window, 'print').mockImplementation(() => {});
    const user = userEvent.setup();
    renderApp(`/events/${EVENT_ID}/schedule`);
    await user.click(await screen.findByRole('button', { name: 'Print' }));
    expect(print).toHaveBeenCalled();
    expect(screen.getByRole('link', { name: 'Download CSV' })).toHaveAttribute(
      'href',
      `/api/v1/events/${EVENT_ID}/schedule.csv`,
    );
  });
});
