import type { PublicEventSummary } from '@hamcomms/shared';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { expectNoAxeViolations } from '../../test/axe.ts';
import {
  EVENT_TYPES,
  eventDetail,
  eventSummary,
  OWNER_PERMISSIONS,
  TEST_EVENT_ID,
} from '../../test/event-fixtures.ts';
import { fakeApi, json, signedInAs, testUser } from '../../test/fake-api.ts';
import { renderApp } from '../../test/render-app.tsx';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const profile = (overrides: object = {}) => ({
  profile: {
    id: 'user-1',
    email: 'parker@example.org',
    kind: 'operator',
    fullName: 'Parker Operator',
    callsign: 'N2OPA',
    mobilePhone: null,
    secondaryPhone: null,
    mailingAddress: null,
    tshirtSize: null,
    licenseClass: null,
    emergencyContactName: null,
    emergencyContactPhone: null,
    contactSharing: false,
    groupContactSharing: false,
    themePreference: 'system',
    previousCallsigns: [],
    homeLocation: {
      label: 'Golden, Colorado',
      countryCode: 'US',
      regionName: 'Colorado',
      county: 'Jefferson County',
    },
    distanceUnit: 'mi',
    operatorSearchOptIn: false,
    ...overrides,
  },
});

const searchUrls = (api: ReturnType<typeof fakeApi>) =>
  api.mock.calls
    .map(([url]) => new URL(String(url), 'http://localhost'))
    .filter((u) => u.pathname === '/api/v1/events')
    .map((u) => Object.fromEntries(u.searchParams));

describe('finding events (FR-19.1–FR-19.3)', () => {
  it('FR-19.3 starts with my groups’ events, then open ones, nearest first; shows distance, positions and gear', async () => {
    const api = fakeApi({
      ...signedInAs(testUser()),
      'GET /api/v1/profile': json(profile()),
      'GET /api/v1/event-types': json(EVENT_TYPES),
      'GET /api/v1/groups': json({ groups: [] }),
      'GET /api/v1/gear-categories': json({ categories: [] }),
      'GET /api/v1/events': json({
        events: [eventSummary({ distanceKm: 32.2, openPositions: 3, gearNeeded: ['Generator'] })],
        origin: 'home',
      }),
    });
    const { container } = renderApp('/events/search');
    const card = within(
      within(await screen.findByRole('list', { name: 'Events' })).getByRole('listitem'),
    );
    expect(card.getByText(/3 operators still needed/)).toBeInTheDocument();
    expect(card.getByText(/20 mi away · Gear needed: Generator/)).toBeInTheDocument();
    expect(searchUrls(api)[0]).toEqual({ near: 'home', sort: 'mine' });
    await expectNoAxeViolations(container);
  });

  it('FR-19.1 changing a filter searches again, keeping the others; distances are sent in km', async () => {
    const api = fakeApi({
      ...signedInAs(testUser()),
      'GET /api/v1/profile': json(profile()),
      'GET /api/v1/event-types': json(EVENT_TYPES),
      'GET /api/v1/groups': json({ groups: [] }),
      'GET /api/v1/gear-categories': json({ categories: [] }),
      'GET /api/v1/events': json({ events: [eventSummary()], origin: 'home' }),
    });
    const user = userEvent.setup();
    renderApp('/events/search');
    await screen.findByRole('list', { name: 'Events' });
    await user.selectOptions(screen.getByLabelText('Within (miles)'), '50');
    await user.click(screen.getByRole('checkbox', { name: 'Needs gear I have' }));
    await waitFor(() =>
      expect(searchUrls(api).at(-1)).toEqual({
        near: 'home',
        sort: 'mine',
        within: '80',
        myGear: 'true',
      }),
    );
    await user.click(screen.getByRole('button', { name: 'Show all events' }));
    await waitFor(() => expect(searchUrls(api).at(-1)).toEqual({}));
  });

  it('FR-7.11 suggests adding a home location when there is none', async () => {
    fakeApi({
      ...signedInAs(testUser()),
      'GET /api/v1/profile': json(profile({ homeLocation: null })),
      'GET /api/v1/events': json({ events: [], origin: null }),
    });
    renderApp('/events/search');
    expect(await screen.findByText(/to see how far away events are/)).toBeInTheDocument();
  });
});

describe('home location and search preferences (FR-7.11–FR-7.13)', () => {
  it('looks up a place on request and saves it; the opt-in starts off', async () => {
    const api = fakeApi({
      ...signedInAs(testUser()),
      'GET /api/v1/profile': json(profile({ homeLocation: null, distanceUnit: null })),
      'GET /api/v1/settings': json({
        organizationName: 'HamComms',
        tshirtSizes: ['M'],
        defaultTimeZone: 'UTC',
      }),
      'GET /api/v1/auth/mfa': json({
        enabled: false,
        totp: false,
        securityKeys: [],
        recoveryCodesLeft: 0,
        required: false,
      }),
      'POST /api/v1/places/lookup': json({
        places: [
          {
            label: 'Golden, Jefferson County, Colorado, United States',
            latitude: 39.7555,
            longitude: -105.2211,
            countryCode: 'US',
            regionName: 'Colorado',
            regionCode: 'US-CO',
            county: 'Jefferson County',
            locality: 'Golden',
            timeZone: 'America/Denver',
          },
        ],
      }),
      'PATCH /api/v1/profile': (body) => Response.json(profile(body as object)),
    });
    const user = userEvent.setup();
    const { container } = renderApp('/profile/location');
    const section = within(await screen.findByRole('region', { name: 'Location and search' }));
    expect(
      section.getByRole('switch', { name: /Let Event Administrators find me/ }),
    ).toHaveAttribute('aria-checked', 'false');
    await user.type(section.getByLabelText('Town, or postal code with country'), 'Golden CO');
    await user.click(section.getByRole('button', { name: 'Look up' }));
    expect(section.getByText('© OpenStreetMap contributors')).toBeInTheDocument();
    await user.click(section.getByRole('button', { name: /Golden, Jefferson County/ }));
    expect(await section.findByText('Home location saved.')).toBeInTheDocument();
    const patch = api.mock.calls.find(
      ([url, init]) => String(url).endsWith('/profile') && init?.method === 'PATCH',
    );
    expect(JSON.parse(String(patch?.[1]?.body))).toEqual({
      homeLocation: {
        label: 'Golden, Jefferson County, Colorado, United States',
        latitude: 39.7555,
        longitude: -105.2211,
        countryCode: 'US',
        regionName: 'Colorado',
        county: 'Jefferson County',
      },
    });
    await expectNoAxeViolations(container);
  });
});

describe('for event managers (FR-4.15, FR-8.5)', () => {
  const owner = testUser({ isEventAdmin: true, ownedEventIds: [TEST_EVENT_ID] });
  const summary: PublicEventSummary = {
    key: 'e1',
    eventTypeName: 'Foot race',
    countryCode: 'US',
    regionName: 'Colorado',
    county: 'Clear Creek County',
    month: '2027-06',
    days: 1,
    stationCount: 7,
    positions: 14,
    openPositions: 5,
    gearNeeded: ['Generator'],
    requestsOpen: true,
  };

  it('FR-4.15 previews the public summary, saying whether it is listed', async () => {
    fakeApi({
      ...signedInAs(owner),
      [`GET /api/v1/events/${TEST_EVENT_ID}`]: json({
        event: eventDetail({ myRoles: ['owner'], permissions: OWNER_PERMISSIONS }),
      }),
      [`GET /api/v1/events/${TEST_EVENT_ID}/public-summary`]: json({
        summary,
        listed: false,
        reason: 'You chose to keep this event off the public page.',
      }),
    });
    const user = userEvent.setup();
    renderApp(`/events/${TEST_EVENT_ID}`);
    await user.click(await screen.findByText('Public summary'));
    expect(
      await screen.findByText(/Not on the public page: You chose to keep/),
    ).toBeInTheDocument();
    expect(screen.getByText('Clear Creek County, Colorado, United States')).toBeInTheDocument();
    expect(screen.getByText(/14 positions · 5 open/)).toBeInTheDocument();
  });

  it('FR-8.5 finds opted-in operators near the event and invites one', async () => {
    const api = fakeApi({
      ...signedInAs(owner),
      'GET /api/v1/profile': json(profile({ distanceUnit: 'km' })),
      'GET /api/v1/gear-categories': json({ categories: [] }),
      [`GET /api/v1/events/${TEST_EVENT_ID}`]: json({
        event: eventDetail({
          myRoles: ['owner'],
          permissions: OWNER_PERMISSIONS,
          latitude: 39.55,
          longitude: -105.78,
        }),
      }),
      [`GET /api/v1/events/${TEST_EVENT_ID}/invitations`]: json({ invitations: [] }),
      'GET /api/v1/operators/search': json({
        operators: [
          {
            userId: 'op-2',
            fullName: 'Quinn Operator',
            callsign: 'N3OPB',
            countryCode: 'US',
            regionName: 'Colorado',
            county: 'Clear Creek County',
            distanceKm: 12.4,
            gear: ['Generator', 'Handheld radio'],
            involved: false,
          },
        ],
      }),
      [`POST /api/v1/events/${TEST_EVENT_ID}/invitations`]: json({ members: 1, newPeople: 0 }, 201),
    });
    const user = userEvent.setup();
    const { container } = renderApp(`/events/${TEST_EVENT_ID}/invitations`);
    const form = within(await screen.findByRole('form', { name: 'Find operators' }));
    await user.selectOptions(await form.findByLabelText('Within (km)'), '25');
    await user.click(form.getByRole('button', { name: 'Search' }));
    const row = within(await screen.findByRole('row', { name: /Quinn Operator/ }));
    expect(row.getByText('12 km')).toBeInTheDocument();
    expect(row.getByText('Generator, Handheld radio')).toBeInTheDocument();
    const call = api.mock.calls.find(([url]) => String(url).includes('/operators/search'));
    expect(String(call?.[0])).toContain('within=25');
    await expectNoAxeViolations(container);
    await user.click(row.getByRole('button', { name: 'Invite Quinn Operator' }));
    expect(await screen.findByText('Quinn Operator was invited.')).toBeInTheDocument();
  });
});
