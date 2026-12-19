import type { EventDetail, EventSummary, Station } from '@hamcomms/shared';
import { screen, waitFor, within } from '@testing-library/react';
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
const BATTERY = '0198a000-0000-7000-8000-0000000000c1';
const ORGANIZER_ID = '0198a000-0000-7000-8000-0000000000d1';

const summary: EventSummary = {
  id: EVENT_ID,
  name: 'Ridgeline 100K',
  startDate: '2027-06-14',
  endDate: '2027-06-15',
  timeZone: 'America/Denver',
  venue: 'Ridgeline Trailhead',
  status: 'open',
  stationCount: 1,
  slotCount: 2,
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

function event(overrides: Partial<EventDetail> = {}): EventDetail {
  return {
    ...summary,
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
    contacts: [
      {
        id: 'k1',
        name: 'Riley Event-Director',
        phone: '(555) 010-0150',
        email: 'director@example.org',
        notes: 'Event director',
        userId: null,
      },
    ],
    coordinators: [{ id: 'c1', fullName: 'Casey Coordinator', callsign: 'N1CRD' }],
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
    ...overrides,
  };
}

const station: Station = {
  id: 's1',
  number: 2,
  name: 'Ridge Top',
  location: 'Mile 18',
  latitude: 39.55,
  longitude: -105.78,
  opensAt: '2027-06-14T13:00:00.000Z',
  closesAt: '2027-06-14T20:00:00.000Z',
  slots: 2,
  notes: null,
  isNetControl: false,
  isMobile: false,
  requiredGear: [
    { categoryId: BATTERY, categoryName: 'Battery', icon: 'battery', quantity: 2, notes: null },
  ],
};

const eventTypes = json({
  types: [
    {
      id: '0198a000-0000-7000-8000-0000000000f1',
      name: 'Foot race',
      sortOrder: 10,
      archived: false,
    },
    { id: '0198a000-0000-7000-8000-0000000000f2', name: 'Parade', sortOrder: 20, archived: false },
  ],
});

const settings = json({
  organizationName: 'County ARES',
  tshirtSizes: ['M', 'L'],
  defaultTimeZone: 'America/Denver',
});
const categories = json({
  categories: [
    {
      id: BATTERY,
      name: 'Battery',
      icon: 'battery',
      isRadio: false,
      sortOrder: 1,
      archived: false,
    },
  ],
});

const bodyOf = (api: ReturnType<typeof fakeApi>, method: string, path: string) =>
  JSON.parse(
    String(
      api.mock.calls.find(
        ([url, init]) => String(url).endsWith(path) && init?.method === method,
      )?.[1]?.body,
    ),
  );

describe('event list (FR-4.9)', () => {
  it('lists events with dates, status and station counts', async () => {
    fakeApi({
      ...signedInAs(testUser()),
      'GET /api/v1/events': json({ events: [summary] }),
    });
    const { container } = renderApp('/events/search');

    const list = await screen.findByRole('list', { name: 'Events' });
    expect(within(list).getByRole('link', { name: 'Ridgeline 100K' })).toHaveAttribute(
      'href',
      `/events/${EVENT_ID}`,
    );
    expect(within(list).getByText('Mon 14 – Tue 15 Jun 2027')).toBeInTheDocument();
    expect(within(list).getByText('Open for requests')).toBeInTheDocument();
    expect(within(list).getByText(/1 station · 2 slots/)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'New event' })).not.toBeInTheDocument();
    await expectNoAxeViolations(container);
  });

  it('FR-4.1 Event Administrators create an event', async () => {
    const api = fakeApi({
      ...signedInAs(testUser({ isEventAdmin: true })),
      'GET /api/v1/events': json({ events: [] }),
      'GET /api/v1/settings': settings,
      'GET /api/v1/event-types': eventTypes,
      'POST /api/v1/events': json({ id: EVENT_ID }, 201),
      [`GET /api/v1/events/${EVENT_ID}`]: json({ event: event() }),
    });
    const { router } = renderApp('/events/mine');

    await userEvent.click(await screen.findByRole('link', { name: 'New event' }));
    await userEvent.type(await screen.findByLabelText('Event name'), 'High Desert 200');
    await userEvent.selectOptions(await screen.findByLabelText('Kind of event'), 'Parade');
    expect(screen.getByLabelText('Time zone')).toHaveValue('America/Denver');
    // An event can't be created as cancelled.
    expect(
      within(screen.getByLabelText('Status')).queryByRole('option', { name: 'Cancelled' }),
    ).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Create event' }));

    await waitFor(() => expect(router.state.location.pathname).toBe(`/events/${EVENT_ID}`));
    expect(bodyOf(api, 'POST', '/api/v1/events')).toMatchObject({
      name: 'High Desert 200',
      timeZone: 'America/Denver',
      venue: null,
      eventTypeId: '0198a000-0000-7000-8000-0000000000f2',
      // FR-4.3: new events start as a Draft, Public.
      status: 'draft',
      visibility: 'public',
    });
  });
});

describe('event page', () => {
  it('FR-4.9 shows details, contacts and coordinators read-only to operators', async () => {
    fakeApi({
      ...signedInAs(testUser()),
      [`GET /api/v1/events/${EVENT_ID}`]: json({ event: event() }),
    });
    const { container } = renderApp(`/events/${EVENT_ID}`);

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Ridgeline 100K' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Paper logs')).toBeInTheDocument();
    expect(screen.getByText('America/Denver (MDT)')).toBeInTheDocument();
    const contacts = screen.getByRole('list', { name: 'Event organizer contacts' });
    expect(within(contacts).getByRole('link', { name: '(555) 010-0150' })).toHaveAttribute(
      'href',
      'tel:(555) 010-0150',
    );
    expect(screen.getByText('Casey Coordinator')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Edit/ })).not.toBeInTheDocument();
    expect(
      screen.queryByRole('region', { name: 'Event Organizer logins' }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Overview/ })).toHaveAttribute('aria-current', 'page');
    await expectNoAxeViolations(container);
  });

  it('FR-4.2 a Coordinator edits details but can’t cancel the event', async () => {
    const api = fakeApi({
      ...signedInAs(testUser({ coordinatorEventIds: [EVENT_ID] })),
      [`GET /api/v1/events/${EVENT_ID}`]: json({
        event: event({
          permissions: {
            manage: true,
            administer: false,
            linkOrganizers: true,
            archive: false,
            transfer: false,
            suspend: false,
            viewStaffing: false,
            viewTeam: false,
          },
        }),
      }),
      [`GET /api/v1/events/${EVENT_ID}/organizer-accounts`]: json({ accounts: [] }),
      [`PUT /api/v1/events/${EVENT_ID}`]: json({ ok: true }),
      'GET /api/v1/event-types': eventTypes,
    });
    renderApp(`/events/${EVENT_ID}`);

    await userEvent.click(await screen.findByRole('button', { name: 'Edit details' }));
    const form = screen.getByRole('form', { name: 'Event details' });
    expect(
      within(within(form).getByLabelText('Status')).queryByRole('option', { name: 'Cancelled' }),
    ).not.toBeInTheDocument();
    await userEvent.clear(within(form).getByLabelText('Tracking method (optional)'));
    await userEvent.type(within(form).getByLabelText('Tracking method (optional)'), 'APRS');
    await userEvent.click(within(form).getByRole('button', { name: 'Save details' }));

    await screen.findByRole('button', { name: 'Edit details' });
    expect(bodyOf(api, 'PUT', `/api/v1/events/${EVENT_ID}`)).toMatchObject({
      trackingMethod: 'APRS',
      endDate: '2027-06-15',
    });
    // Coordinators see the organizer logins section but no Administration section.
    expect(screen.getByRole('region', { name: 'Event Organizer logins' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Administration' })).not.toBeInTheDocument();
  });

  it('FR-1.5 FR-1.12 an Administrator appoints a Coordinator, with the contact notice', async () => {
    const api = fakeApi({
      ...signedInAs(testUser({ isAdmin: true })),
      [`GET /api/v1/events/${EVENT_ID}`]: json({
        event: event({
          permissions: {
            manage: true,
            administer: true,
            linkOrganizers: true,
            archive: false,
            transfer: false,
            suspend: false,
            viewStaffing: false,
            viewTeam: false,
          },
        }),
      }),
      [`GET /api/v1/events/${EVENT_ID}/organizer-accounts`]: json({ accounts: [] }),
      'GET /api/v1/operators': json({
        operators: [
          { id: 'c1', callsign: 'N1CRD', fullName: 'Casey Coordinator', active: true },
          { id: 'o2', callsign: 'N2OPA', fullName: 'Parker Operator', active: true },
        ],
      }),
      [`PUT /api/v1/events/${EVENT_ID}/coordinators/o2`]: json({ ok: true }),
    });
    const { container } = renderApp(`/events/${EVENT_ID}`);

    const select = await screen.findByLabelText('Add an Event Coordinator');
    expect(select).toHaveAccessibleDescription(/visible to this event’s Event Organizers/);
    await waitFor(() =>
      expect(
        within(select)
          .getAllByRole('option')
          .map((o) => o.textContent),
      ).toEqual(['Choose an operator', 'N2OPA – Parker Operator']),
    );
    await userEvent.selectOptions(select, 'N2OPA – Parker Operator');
    await userEvent.click(screen.getByRole('button', { name: 'Add coordinator' }));

    expect(await screen.findByText('Event Coordinator added and emailed.')).toBeInTheDocument();
    expect(
      api.mock.calls.some(
        ([url, init]) => String(url).endsWith('/coordinators/o2') && init?.method === 'PUT',
      ),
    ).toBe(true);
    expect(screen.getByRole('form', { name: 'Copy event' })).toBeInTheDocument();
    await expectNoAxeViolations(container);
  });

  it('FR-4.5 an event manager adds an organizer contact', async () => {
    const api = fakeApi({
      ...signedInAs(testUser({ coordinatorEventIds: [EVENT_ID] })),
      [`GET /api/v1/events/${EVENT_ID}`]: json({
        event: event({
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
          permissions: {
            manage: true,
            administer: false,
            linkOrganizers: true,
            archive: false,
            transfer: false,
            suspend: false,
            viewStaffing: false,
            viewTeam: false,
          },
        }),
      }),
      [`GET /api/v1/events/${EVENT_ID}/organizer-accounts`]: json({
        accounts: [{ id: ORGANIZER_ID, fullName: 'Oakley Organizer', email: 'oakley@example.org' }],
      }),
      [`POST /api/v1/events/${EVENT_ID}/contacts`]: json({ id: 'k2' }, 201),
    });
    renderApp(`/events/${EVENT_ID}`);

    await userEvent.click(await screen.findByRole('button', { name: 'Add contact' }));
    const form = screen.getByRole('form', { name: 'Add contact' });
    await userEvent.type(within(form).getByLabelText('Name'), 'Oakley Organizer');
    await userEvent.type(within(form).getByLabelText('Email (optional)'), 'oakley@example.org');
    await userEvent.selectOptions(
      within(form).getByLabelText('Event Organizer account (optional)'),
      'Oakley Organizer (oakley@example.org)',
    );
    await userEvent.click(within(form).getByRole('button', { name: 'Add contact' }));

    await waitFor(() => expect(screen.queryByRole('form', { name: 'Add contact' })).toBeNull());
    await waitFor(() =>
      expect(bodyOf(api, 'POST', `/api/v1/events/${EVENT_ID}/contacts`)).toEqual({
        name: 'Oakley Organizer',
        phone: null,
        email: 'oakley@example.org',
        notes: null,
        userId: ORGANIZER_ID,
      }),
    );
  });
});

describe('stations (FR-5, FR-6)', () => {
  it('FR-6.3 shows stations in event time with required gear and a map link', async () => {
    fakeApi({
      ...signedInAs(testUser()),
      [`GET /api/v1/events/${EVENT_ID}`]: json({ event: event() }),
      [`GET /api/v1/events/${EVENT_ID}/stations`]: json({ stations: [station] }),
    });
    const { container } = renderApp(`/events/${EVENT_ID}/stations`);

    const list = await screen.findByRole('list', { name: 'Stations' });
    expect(within(list).getByRole('heading', { name: 'Station 2: Ridge Top' })).toBeInTheDocument();
    // 13:00–20:00 UTC is 07:00–14:00 in Denver in June.
    expect(within(list).getByText('Mon 14 Jun 07:00 – 14:00')).toBeInTheDocument();
    expect(
      within(list).getByRole('list', { name: 'Required gear for Ridge Top' }),
    ).toHaveTextContent('2 × Battery');
    expect(within(list).getByRole('link', { name: /Map/ })).toHaveAttribute(
      'href',
      expect.stringContaining('mlat=39.55&mlon=-105.78'),
    );
    expect(screen.queryByRole('button', { name: 'Add station' })).not.toBeInTheDocument();
    await expectNoAxeViolations(container);
  });

  it('FR-5.1 an event manager adds a station in event time, with required gear', async () => {
    const api = fakeApi({
      ...signedInAs(testUser({ coordinatorEventIds: [EVENT_ID] })),
      [`GET /api/v1/events/${EVENT_ID}`]: json({
        event: event({
          permissions: {
            manage: true,
            administer: false,
            linkOrganizers: true,
            archive: false,
            transfer: false,
            suspend: false,
            viewStaffing: false,
            viewTeam: false,
          },
        }),
      }),
      [`GET /api/v1/events/${EVENT_ID}/stations`]: json({ stations: [] }),
      'GET /api/v1/gear-categories': categories,
      [`POST /api/v1/events/${EVENT_ID}/stations`]: json({ id: 's2' }, 201),
    });
    const { container } = renderApp(`/events/${EVENT_ID}/stations`);

    await userEvent.click(await screen.findByRole('button', { name: 'Add station' }));
    const form = screen.getByRole('form', { name: 'Add station' });
    // The first station is numbered 00.
    expect(within(form).getByLabelText('Number')).toHaveValue('00');
    await userEvent.type(within(form).getByLabelText('Name'), 'Net Control');
    await userEvent.click(within(form).getByRole('switch', { name: /Net Control/ }));
    expect(within(form).getByLabelText('Opens')).toHaveValue('2027-06-14T06:00');
    await userEvent.click(within(form).getByRole('button', { name: 'One more slot' }));
    await userEvent.click(within(form).getByRole('button', { name: 'Add required gear' }));
    const gear = within(form).getByRole('group', { name: 'Required gear 1' });
    await userEvent.selectOptions(within(gear).getByLabelText('Category'), 'Battery');
    await expectNoAxeViolations(container);
    await userEvent.click(within(form).getByRole('button', { name: 'Add station' }));

    await waitFor(() =>
      expect(bodyOf(api, 'POST', `/api/v1/events/${EVENT_ID}/stations`)).toEqual({
        number: 0,
        name: 'Net Control',
        location: null,
        latitude: null,
        longitude: null,
        opensAt: '2027-06-14T06:00',
        closesAt: '2027-06-14T12:00',
        slots: 2,
        notes: null,
        isNetControl: true,
        isMobile: false,
        requiredGear: [{ categoryId: BATTERY, quantity: 1, notes: null }],
      }),
    );
  });

  it('numbers a new station with the lowest free number and says when Net Control moves', async () => {
    fakeApi({
      ...signedInAs(testUser({ isAdmin: true })),
      [`GET /api/v1/events/${EVENT_ID}`]: json({
        event: event({
          permissions: {
            manage: true,
            administer: true,
            linkOrganizers: true,
            archive: false,
            transfer: false,
            suspend: false,
            viewStaffing: false,
            viewTeam: false,
          },
        }),
      }),
      [`GET /api/v1/events/${EVENT_ID}/stations`]: json({
        stations: [
          { ...station, id: 's0', number: 0, name: 'Base', isNetControl: true },
          { ...station, id: 's1', number: 1, name: 'Start' },
          station,
        ],
      }),
      'GET /api/v1/gear-categories': categories,
    });
    renderApp(`/events/${EVENT_ID}/stations`);

    expect(await screen.findByText('Net Control')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Add station' }));
    const form = screen.getByRole('form', { name: 'Add station' });
    expect(within(form).getByLabelText('Number')).toHaveValue('03');
    await userEvent.click(within(form).getByRole('switch', { name: /Net Control/ }));
    expect(within(form).getByRole('status')).toHaveTextContent(
      'This replaces Base as Net Control.',
    );
  });

  it('FR-5.4 says when a station closes before it opens', async () => {
    fakeApi({
      ...signedInAs(testUser({ isAdmin: true })),
      [`GET /api/v1/events/${EVENT_ID}`]: json({
        event: event({
          permissions: {
            manage: true,
            administer: true,
            linkOrganizers: true,
            archive: false,
            transfer: false,
            suspend: false,
            viewStaffing: false,
            viewTeam: false,
          },
        }),
      }),
      [`GET /api/v1/events/${EVENT_ID}/stations`]: json({ stations: [] }),
      'GET /api/v1/gear-categories': categories,
    });
    renderApp(`/events/${EVENT_ID}/stations`);

    await userEvent.click(await screen.findByRole('button', { name: 'Add station' }));
    const form = screen.getByRole('form', { name: 'Add station' });
    await userEvent.type(within(form).getByLabelText('Name'), 'Backwards');
    const closes = within(form).getByLabelText('Closes');
    await userEvent.clear(closes);
    await userEvent.type(closes, '2027-06-14T05:00');
    await userEvent.type(within(form).getByLabelText('Latitude (optional)'), '39.5');
    await userEvent.click(within(form).getByRole('button', { name: 'Add station' }));

    expect(await screen.findByText('The station must close after it opens.')).toBeInTheDocument();
    expect(screen.getByText('Enter both latitude and longitude, or neither.')).toBeInTheDocument();
  });
});

describe('documentation (FR-4.7, FR-4.8)', () => {
  it('shows the documentation and its files to everyone who can see the event', async () => {
    fakeApi({
      ...signedInAs(testUser({ kind: 'organizer', callsign: null, organizerEventIds: [EVENT_ID] })),
      [`GET /api/v1/events/${EVENT_ID}`]: json({ event: event() }),
      [`GET /api/v1/events/${EVENT_ID}/documents`]: json({
        documentation: '<h2>Frequencies</h2><p>Primary 146.520 MHz.</p>',
        guidelines: '',
      }),
      [`GET /api/v1/events/${EVENT_ID}/files`]: json({
        files: [
          {
            id: 'f1',
            name: 'Course map.pdf',
            contentType: 'application/pdf',
            sizeBytes: 250_000,
            uploadedAt: '2027-05-01T00:00:00Z',
            uploadedBy: 'Casey Coordinator',
          },
        ],
      }),
    });
    const { container } = renderApp(`/events/${EVENT_ID}/documentation`);

    expect(await screen.findByRole('heading', { name: 'Frequencies' })).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: 'Course map.pdf' })).toHaveAttribute(
      'href',
      `/api/v1/events/${EVENT_ID}/files/f1`,
    );
    expect(screen.getByText('244 KB · Casey Coordinator')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Edit/ })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Attach a file')).not.toBeInTheDocument();
    await expectNoAxeViolations(container);
  });

  it('TR-2.9 an event manager edits the guidelines with the rich-text editor', async () => {
    const api = fakeApi({
      ...signedInAs(testUser({ coordinatorEventIds: [EVENT_ID] })),
      [`GET /api/v1/events/${EVENT_ID}`]: json({
        event: event({
          permissions: {
            manage: true,
            administer: false,
            linkOrganizers: true,
            archive: false,
            transfer: false,
            suspend: false,
            viewStaffing: false,
            viewTeam: false,
          },
        }),
      }),
      [`GET /api/v1/events/${EVENT_ID}/documents`]: json({
        documentation: '',
        guidelines: '<p>Check in by voice.</p>',
      }),
      [`PUT /api/v1/events/${EVENT_ID}/documents/guidelines`]: json({ html: '<p>ok</p>' }),
    });
    renderApp(`/events/${EVENT_ID}/guidelines`);

    await userEvent.click(await screen.findByRole('button', { name: 'Edit guidelines' }));
    expect(await screen.findByRole('textbox', { name: 'Guidelines' })).toHaveTextContent(
      'Check in by voice.',
    );
    expect(screen.getByRole('toolbar', { name: 'Guidelines formatting' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() =>
      expect(bodyOf(api, 'PUT', `/api/v1/events/${EVENT_ID}/documents/guidelines`)).toEqual({
        html: '<p>Check in by voice.</p>',
      }),
    );
  });

  it('an event manager attaches a file', async () => {
    const api = fakeApi({
      ...signedInAs(testUser({ coordinatorEventIds: [EVENT_ID] })),
      [`GET /api/v1/events/${EVENT_ID}`]: json({
        event: event({
          permissions: {
            manage: true,
            administer: false,
            linkOrganizers: true,
            archive: false,
            transfer: false,
            suspend: false,
            viewStaffing: false,
            viewTeam: false,
          },
        }),
      }),
      [`GET /api/v1/events/${EVENT_ID}/documents`]: json({ documentation: '', guidelines: '' }),
      [`GET /api/v1/events/${EVENT_ID}/files`]: json({ files: [] }),
      [`POST /api/v1/events/${EVENT_ID}/files`]: json({ id: 'f2' }, 201),
    });
    renderApp(`/events/${EVENT_ID}/documentation`);

    const file = new File(['%PDF-1.4'], 'plan.pdf', { type: 'application/pdf' });
    await userEvent.upload(await screen.findByLabelText('Attach a file'), file);

    expect(await screen.findByText('plan.pdf attached.')).toBeInTheDocument();
    const [, init] = api.mock.calls.find(([, i]) => i?.method === 'POST')!;
    expect(init?.body).toBeInstanceOf(FormData);
    expect((init?.body as FormData).get('file')).toBe(file);
  });
});
