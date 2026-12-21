import type {
  GearItem,
  MyEventRequest,
  MyRequestSummary,
  EventDetail,
  EventSummary,
  RequestWindow,
  Station,
} from '@hamcomms/shared';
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
const OTHER_ID = '0198a000-0000-7000-8000-0000000000a2';
const NET = '0198a000-0000-7000-8000-0000000000b0';
const RIDGE = '0198a000-0000-7000-8000-0000000000b2';
const RADIO = '0198a000-0000-7000-8000-0000000000e1';

const summary: EventSummary = {
  id: EVENT_ID,
  name: 'Ridgeline 100K',
  startDate: '2099-06-14',
  endDate: '2099-06-15',
  timeZone: 'America/Denver',
  venue: 'Ridgeline Trailhead',
  status: 'open',
  stationCount: 2,
  slotCount: 4,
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
};
const past: EventSummary = {
  ...summary,
  id: OTHER_ID,
  name: 'Canyon Rim 50',
  startDate: '2020-09-12',
  endDate: '2020-09-12',
  status: 'completed',
  myRequest: { status: 'assigned', availability: 'available' },
};
const detail: EventDetail = {
  ...summary,
  trackingMethod: null,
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
    manage: false,
    administer: false,
    linkOrganizers: false,
    archive: false,
    transfer: false,
    suspend: false,
    viewStaffing: false,
    viewTeam: false,
  },
};

const station = (id: string, number: number, name: string): Station => ({
  id,
  number,
  name,
  location: null,
  latitude: null,
  longitude: null,
  opensAt: '2099-06-14T12:00:00.000Z',
  closesAt: '2099-06-15T02:00:00.000Z',
  slots: 2,
  notes: null,
  isNetControl: number === 0,
  isMobile: false,
  requiredGear: [],
});
const stations = [station(NET, 0, 'Net Control'), station(RIDGE, 2, 'Ridge Top')];
const radio: GearItem = {
  id: RADIO,
  categoryId: 'cat',
  categoryName: 'Handheld radio',
  icon: 'handy-talkie',
  isRadio: true,
  description: 'Dual-band handheld',
  quantity: 1,
  notes: null,
  bandCodes: [],
  otherBands: null,
  modes: [],
  powerWatts: null,
};
const OPEN: RequestWindow = { canCreate: true, canChange: true, reason: null };

function eventHandlers(overrides: Record<string, unknown> = {}) {
  return {
    ...signedInAs(testUser()),
    'GET /api/v1/events': json({ events: [summary, past] }),
    [`GET /api/v1/events/${EVENT_ID}`]: json({ event: detail }),
    [`GET /api/v1/events/${EVENT_ID}/stations`]: json({ stations }),
    'GET /api/v1/gear': json({ items: [radio] }),
    ...overrides,
  } as Parameters<typeof fakeApi>[0];
}

describe('calendar (FR-9)', () => {
  it('FR-9.1 FR-9.3 lists upcoming and past events with your request status', async () => {
    fakeApi(eventHandlers());
    const { container } = renderApp('/calendar?view=list');

    const upcoming = await screen.findByRole('region', { name: 'Upcoming events' });
    expect(within(upcoming).getByRole('link', { name: 'Ridgeline 100K' })).toBeInTheDocument();
    expect(
      within(upcoming).getByRole('link', { name: 'Request to work Ridgeline 100K' }),
    ).toHaveAttribute('href', `/events/${EVENT_ID}/request`);
    const pastEvents = screen.getByRole('region', { name: 'Past events' });
    expect(within(pastEvents).getByText('Assigned')).toBeInTheDocument();
    await expectNoAxeViolations(container);
  });

  it('FR-9.1 the month grid shows a multi-day event on each of its days', async () => {
    fakeApi(eventHandlers());
    const user = userEvent.setup();
    const { container } = renderApp('/calendar?view=month&month=2099-06');

    const grid = await screen.findByRole('table', { name: 'Events in June 2099' });
    expect(within(grid).getAllByRole('link', { name: 'Ridgeline 100K' })).toHaveLength(2);
    await expectNoAxeViolations(container);

    await user.click(screen.getByRole('button', { name: 'Next month' }));
    expect(await screen.findByRole('table', { name: 'Events in July 2099' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Ridgeline 100K' })).not.toBeInTheDocument();
  });

  it('marks today in the month grid', async () => {
    fakeApi(eventHandlers());
    renderApp('/calendar?view=month');
    const grid = await screen.findByRole('table');
    expect(grid.querySelector('[aria-current="date"]')).toHaveTextContent('(today)');
  });

  it('the rotary switch changes the view; Mine shows only your events', async () => {
    fakeApi(eventHandlers());
    const user = userEvent.setup();
    renderApp('/calendar?view=list');
    await screen.findByRole('link', { name: 'Ridgeline 100K' });

    await user.click(screen.getByRole('button', { name: 'Mine' }));
    expect(screen.getByRole('button', { name: 'Mine' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByRole('link', { name: 'Ridgeline 100K' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Canyon Rim 50' })).toBeInTheDocument();
  });

  it('FR-1.8 Event Organizers aren’t offered requests', async () => {
    fakeApi(
      eventHandlers({
        ...signedInAs(testUser({ kind: 'organizer', organizerEventIds: [EVENT_ID] })),
      }),
    );
    renderApp('/calendar?view=list');
    await screen.findByRole('link', { name: 'Ridgeline 100K' });
    expect(screen.queryByRole('link', { name: /Request to work/ })).not.toBeInTheDocument();
  });
});

describe('request to work (FR-10)', () => {
  it('FR-10.1 FR-10.2 FR-10.4 sends stations in order of preference, with gear', async () => {
    let sent: unknown;
    const saved: MyEventRequest = {
      id: 'r1',
      availability: 'available',
      status: 'pending',
      stations: [
        { id: RIDGE, number: 2, name: 'Ridge Top' },
        { id: NET, number: 0, name: 'Net Control' },
      ],
      anyStation: false,
      gear: [{ id: RADIO, description: 'Dual-band handheld', icon: 'handy-talkie' }],
      availableFrom: null,
      availableUntil: null,
      notes: null,
      updatedAt: '2099-01-01T00:00:00.000Z',
    };
    fakeApi(
      eventHandlers({
        [`GET /api/v1/events/${EVENT_ID}/my-request`]: json({ request: null, window: OPEN }),
        [`PUT /api/v1/events/${EVENT_ID}/my-request`]: (body: unknown) => {
          sent = body;
          return Response.json({ request: saved, window: OPEN });
        },
      }),
    );
    const user = userEvent.setup();
    const { container } = renderApp(`/events/${EVENT_ID}/request`);

    const form = await screen.findByRole('form', { name: 'Request to work' });
    await expectNoAxeViolations(container);
    await user.selectOptions(within(form).getByLabelText('Add a station'), NET);
    await user.selectOptions(within(form).getByLabelText('Add a station'), RIDGE);
    await user.click(within(form).getByRole('button', { name: 'Move Ridge Top up' }));
    await user.click(within(form).getByRole('button', { name: 'Dual-band handheld' }));
    await user.click(within(form).getByRole('button', { name: 'Send request' }));

    expect(await screen.findByText('Request sent.')).toBeInTheDocument();
    expect(sent).toMatchObject({
      availability: 'available',
      stationIds: [RIDGE, NET],
      anyStation: false,
      gearItemIds: [RADIO],
      availableFrom: null,
    });
    const shown = screen.getByRole('region', { name: 'Your request' });
    expect(within(shown).getByText('Pending')).toBeInTheDocument();
    expect(within(shown).getByText('02 Ridge Top')).toBeInTheDocument();
  });

  it('FR-10.2 shows station hours, and needs a station or Any station', async () => {
    let sent: unknown;
    fakeApi(
      eventHandlers({
        [`GET /api/v1/events/${EVENT_ID}/my-request`]: json({ request: null, window: OPEN }),
        [`PUT /api/v1/events/${EVENT_ID}/my-request`]: (body: unknown) => {
          sent = body;
          return Response.json({ error: { code: 'X', message: 'Stop here.' } }, { status: 409 });
        },
      }),
    );
    const user = userEvent.setup();
    renderApp(`/events/${EVENT_ID}/request`);
    const form = await screen.findByRole('form', { name: 'Request to work' });
    // Open hours in event time (Denver, UTC−6), so operators can check they're free.
    expect(
      within(form).getByRole('option', { name: /02 Ridge Top · .*06:00 – 20:00/ }),
    ).toBeInTheDocument();
    expect(within(form).getByText(/event time \(MDT\)/)).toBeInTheDocument();

    await user.click(within(form).getByRole('button', { name: 'Send request' }));
    expect(await within(form).findByRole('alert')).toHaveTextContent(
      'Choose at least one station, or Any station.',
    );
    expect(sent).toBeUndefined();

    await user.selectOptions(within(form).getByLabelText('Add a station'), RIDGE);
    expect(
      within(within(form).getByRole('list', { name: 'Your station choices' })).getByText(
        /06:00 – 20:00/,
      ),
    ).toBeInTheDocument();
    await user.click(
      within(form).getByRole('switch', { name: 'Or any other station where I’m needed' }),
    );
    await user.click(within(form).getByRole('button', { name: 'Send request' }));
    await screen.findByText('Stop here.');
    expect(sent).toMatchObject({ stationIds: [RIDGE], anyStation: true });
  });

  it('FR-10.5 sends a partial time window in event time', async () => {
    let sent: { availableFrom?: string; availableUntil?: string } = {};
    fakeApi(
      eventHandlers({
        [`GET /api/v1/events/${EVENT_ID}/my-request`]: json({ request: null, window: OPEN }),
        [`PUT /api/v1/events/${EVENT_ID}/my-request`]: (body: unknown) => {
          sent = body as typeof sent;
          return Response.json({ error: { code: 'X', message: 'Stop here.' } }, { status: 409 });
        },
      }),
    );
    const user = userEvent.setup();
    renderApp(`/events/${EVENT_ID}/request`);
    await user.click(await screen.findByRole('switch', { name: 'Any station where I’m needed' }));
    await user.click(
      screen.getByRole('switch', { name: 'I’m available for only part of the event' }),
    );
    // Defaults to the first and last station times, in event time (Denver, UTC−6).
    expect(screen.getByLabelText('Available from')).toHaveValue('2099-06-14T06:00');
    expect(screen.getByLabelText('Available until')).toHaveValue('2099-06-14T20:00');
    await user.click(screen.getByRole('button', { name: 'Send request' }));
    await screen.findByText('Stop here.');
    expect(sent).toMatchObject({
      availableFrom: '2099-06-14T06:00',
      availableUntil: '2099-06-14T20:00',
    });
  });

  it('FR-10.6 changes and withdraws a request', async () => {
    const existing: MyEventRequest = {
      id: 'r1',
      availability: 'maybe',
      status: 'pending',
      stations: [],
      anyStation: true,
      gear: [],
      availableFrom: null,
      availableUntil: null,
      notes: 'Can drive.',
      updatedAt: '2099-01-01T00:00:00.000Z',
    };
    let withdrawn = false;
    fakeApi(
      eventHandlers({
        [`GET /api/v1/events/${EVENT_ID}/my-request`]: json({ request: existing, window: OPEN }),
        [`PUT /api/v1/events/${EVENT_ID}/my-request`]: (body: unknown) =>
          Response.json({
            request: { ...existing, ...(body as object), stations: [], gear: [] },
            window: OPEN,
          }),
        [`DELETE /api/v1/events/${EVENT_ID}/my-request`]: () => {
          withdrawn = true;
          return Response.json({ request: { ...existing, status: 'withdrawn' }, window: OPEN });
        },
      }),
    );
    const user = userEvent.setup();
    renderApp(`/events/${EVENT_ID}/request`);

    const shown = await screen.findByRole('region', { name: 'Your request' });
    expect(within(shown).getByText('Maybe')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Change request' }));
    await user.click(screen.getByRole('radio', { name: 'Available' }));
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByText('Request updated.')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Withdraw' }));
    expect(await screen.findByText('Request withdrawn.')).toBeInTheDocument();
    expect(withdrawn).toBe(true);
    // A withdrawn request can be sent again while the event is open.
    expect(screen.getByText(/You withdrew your earlier request/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Send request' })).toBeInTheDocument();
  });

  it('FR-10.7 explains why a request can’t be made', async () => {
    fakeApi(
      eventHandlers({
        [`GET /api/v1/events/${EVENT_ID}/my-request`]: json({
          request: null,
          window: {
            canCreate: false,
            canChange: true,
            reason: 'New requests can be made only while the event is Open for Requests.',
          },
        }),
      }),
    );
    renderApp(`/events/${EVENT_ID}/request`);
    expect(
      await screen.findByText(/only while the event is Open for Requests/),
    ).toBeInTheDocument();
    expect(screen.queryByRole('form', { name: 'Request to work' })).not.toBeInTheDocument();
  });

  it('FR-10.9 requests to work from the overview, with the same form', async () => {
    let sent: unknown;
    const saved: MyEventRequest = {
      id: 'r1',
      availability: 'available',
      status: 'pending',
      stations: [],
      anyStation: true,
      gear: [],
      availableFrom: null,
      availableUntil: null,
      notes: null,
      updatedAt: '2099-01-01T00:00:00.000Z',
    };
    fakeApi(
      eventHandlers({
        [`GET /api/v1/events/${EVENT_ID}/my-request`]: json({ request: null, window: OPEN }),
        [`PUT /api/v1/events/${EVENT_ID}/my-request`]: (body: unknown) => {
          sent = body;
          return Response.json({ request: saved, window: OPEN });
        },
      }),
    );
    const user = userEvent.setup();
    const { container } = renderApp(`/events/${EVENT_ID}`);

    expect(await screen.findByRole('link', { name: /Request to Work/ })).toBeInTheDocument();
    const open = await screen.findByRole('button', { name: 'Request to Work Ridgeline 100K' });
    expect(screen.queryByRole('form', { name: 'Request to work' })).not.toBeInTheDocument();
    await user.click(open);
    const form = await screen.findByRole('form', { name: 'Request to work' });
    await expectNoAxeViolations(container);
    await user.click(within(form).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('form', { name: 'Request to work' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Request to Work Ridgeline 100K' }));
    const again = await screen.findByRole('form', { name: 'Request to work' });
    await user.click(within(again).getByRole('switch', { name: 'Any station where I’m needed' }));
    await user.click(within(again).getByRole('button', { name: 'Send request' }));

    expect(await screen.findByText('Request sent.')).toBeInTheDocument();
    expect(sent).toMatchObject({ availability: 'available', anyStation: true });
    const shown = screen.getByRole('region', { name: 'Your request' });
    expect(within(shown).getByText('Pending')).toBeInTheDocument();
    expect(within(shown).getByRole('button', { name: 'Change request' })).toBeInTheDocument();
    // The event's details are still there.
    expect(screen.getByRole('region', { name: 'Details' })).toBeInTheDocument();
  });

  it('FR-10.9 the overview offers nothing when requests can’t be made', async () => {
    fakeApi(
      eventHandlers({
        [`GET /api/v1/events/${EVENT_ID}/my-request`]: json({
          request: null,
          window: { canCreate: false, canChange: false, reason: 'Requests are closed.' },
        }),
      }),
    );
    renderApp(`/events/${EVENT_ID}`);
    await screen.findByRole('region', { name: 'Details' });
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByRole('button', { name: /Request to Work/ })).not.toBeInTheDocument();
    expect(screen.queryByText('Requests are closed.')).not.toBeInTheDocument();
  });

  it('only operators get the Request softkey', async () => {
    fakeApi(
      eventHandlers({
        ...signedInAs(testUser({ kind: 'organizer', organizerEventIds: [EVENT_ID] })),
      }),
    );
    renderApp(`/events/${EVENT_ID}`);
    await screen.findByRole('link', { name: /Overview/ });
    expect(screen.queryByRole('link', { name: /Request/ })).not.toBeInTheDocument();
  });
});

describe('Home page (FR-10.8, FR-22.5)', () => {
  it('lists your requests with their status', async () => {
    const mine: MyRequestSummary[] = [
      {
        id: 'r1',
        eventId: EVENT_ID,
        eventName: 'Ridgeline 100K',
        startDate: '2099-06-14',
        endDate: '2099-06-15',
        timeZone: 'America/Denver',
        eventStatus: 'open',
        availability: 'available',
        status: 'pending',
        stations: [{ number: 2, name: 'Ridge Top' }],
        anyStation: true,
        updatedAt: '2099-01-01T00:00:00.000Z',
      },
    ];
    fakeApi(eventHandlers({ 'GET /api/v1/requests/mine': json({ requests: mine }) }));
    const { container } = renderApp('/home');

    const list = await screen.findByRole('list', { name: 'My requests' });
    expect(within(list).getByRole('link', { name: 'Ridgeline 100K' })).toHaveAttribute(
      'href',
      `/events/${EVENT_ID}/request`,
    );
    expect(within(list).getByText('Pending')).toBeInTheDocument();
    expect(within(list).getByText('Stations: 02 Ridge Top, then any station')).toBeInTheDocument();
    await expectNoAxeViolations(container);
  });
});
