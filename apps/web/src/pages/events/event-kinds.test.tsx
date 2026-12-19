import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { expectNoAxeViolations } from '../../test/axe.ts';
import {
  EVENT_TYPES,
  eventDetail,
  eventSummary,
  OWNER_PERMISSIONS,
  PARADE,
  TEST_EVENT_ID,
} from '../../test/event-fixtures.ts';
import { fakeApi, json, signedInAs, testUser } from '../../test/fake-api.ts';
import { renderApp } from '../../test/render-app.tsx';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const bodyOf = (api: ReturnType<typeof fakeApi>, method: string, path: string) =>
  JSON.parse(
    String(
      api.mock.calls.find(
        ([url, init]) => String(url).endsWith(path) && init?.method === method,
      )?.[1]?.body,
    ),
  );

const owner = testUser({ isEventAdmin: true, ownedEventIds: [TEST_EVENT_ID] });

describe('the event form: kind, place and visibility (FR-4.13, FR-4.14, FR-4.18)', () => {
  it('TR-2.14 looks a place up on request, fills in the region and suggests the time zone', async () => {
    const api = fakeApi({
      ...signedInAs(owner),
      'GET /api/v1/settings': json({ defaultTimeZone: 'America/Denver', tshirtSizes: [] }),
      'GET /api/v1/event-types': json(EVENT_TYPES),
      'POST /api/v1/places/lookup': json({
        places: [
          {
            label: 'Vancouver, British Columbia, Canada',
            latitude: 49.28,
            longitude: -123.12,
            countryCode: 'CA',
            regionName: 'British Columbia',
            regionCode: 'CA-BC',
            county: 'Metro Vancouver',
            locality: 'Vancouver',
            timeZone: 'America/Vancouver',
          },
        ],
      }),
      'POST /api/v1/events': json({ id: TEST_EVENT_ID }, 201),
      [`GET /api/v1/events/${TEST_EVENT_ID}`]: json({ event: eventDetail() }),
    });
    const { container } = renderApp('/events/new');
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText('Event name'), 'Harbour Lights Parade');
    await user.selectOptions(screen.getByLabelText('Kind of event'), 'Parade');
    await user.type(screen.getByLabelText('Address or place'), 'Vancouver');
    await user.click(screen.getByRole('button', { name: 'Look up place' }));
    const found = await screen.findByRole('list', { name: 'Places found' });
    expect(screen.getByText('© OpenStreetMap contributors')).toBeInTheDocument();
    await expectNoAxeViolations(container);
    await user.click(within(found).getByRole('button', { name: /Vancouver/ }));
    expect(screen.getByLabelText('Country code')).toHaveValue('CA');
    expect(screen.getByLabelText('Region')).toHaveValue('British Columbia');
    expect(screen.getByLabelText('County or district')).toHaveValue('Metro Vancouver');
    expect(screen.getByLabelText('City or town (optional)')).toHaveValue('Vancouver');
    expect(screen.getByLabelText('Time zone')).toHaveValue('America/Vancouver');
    expect(screen.getByText(/Time zone set to America\/Vancouver/)).toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: /Invite only/ }));
    await user.click(screen.getByRole('button', { name: 'Create event' }));

    await waitFor(() =>
      expect(bodyOf(api, 'POST', '/api/v1/events')).toMatchObject({
        name: 'Harbour Lights Parade',
        eventTypeId: PARADE,
        location: 'Vancouver',
        latitude: 49.28,
        longitude: -123.12,
        countryCode: 'CA',
        regionName: 'British Columbia',
        regionCode: 'CA-BC',
        county: 'Metro Vancouver',
        locality: 'Vancouver',
        geocoded: true,
        timeZone: 'America/Vancouver',
        status: 'draft',
        visibility: 'invite',
      }),
    );
  });

  it('NFR-3.7 when the lookup is unavailable, the region is typed instead', async () => {
    fakeApi({
      ...signedInAs(owner),
      'GET /api/v1/settings': json({ defaultTimeZone: 'UTC', tshirtSizes: [] }),
      'GET /api/v1/event-types': json(EVENT_TYPES),
      'POST /api/v1/places/lookup': json(
        {
          error: { code: 'LOOKUP_UNAVAILABLE', message: 'Place lookup isn’t available right now.' },
        },
        503,
      ),
    });
    renderApp('/events/new');
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText('Address or place'), 'Truro');
    await user.click(screen.getByRole('button', { name: 'Look up place' }));
    expect(await screen.findByText(/isn’t available right now/)).toBeInTheDocument();
    await user.type(screen.getByLabelText('Country code'), 'GB');
    expect(screen.getByLabelText('Country code')).toHaveValue('GB');
  });

  it('FR-4.3 FR-4.14 the event shows its kind, region and who can see it', async () => {
    fakeApi({
      ...signedInAs(testUser()),
      [`GET /api/v1/events/${TEST_EVENT_ID}`]: json({
        event: eventDetail({
          visibility: 'invite',
          ownerGroup: null,
          visibleGroup: null,
          invited: true,
          assigned: false,
          distanceKm: null,
          openPositions: 0,
          gearNeeded: [],
          location: 'Waterfront Road',
          latitude: 49.29,
          longitude: -123.11,
          geocoded: true,
          earlierYears: [{ id: 'old', name: 'Ridgeline 100K 2026', startDate: '2026-06-15' }],
        }),
      }),
    });
    const { container } = renderApp(`/events/${TEST_EVENT_ID}`);
    const details = await screen.findByText('Kind of event', { selector: 'dt' });
    expect(details.closest('dl')).toHaveTextContent('Colorado, US');
    expect(details.closest('dl')).toHaveTextContent('Invite only');
    expect(screen.getByRole('link', { name: 'Ridgeline 100K 2026' })).toBeInTheDocument();
    expect(screen.getAllByText('© OpenStreetMap contributors').length).toBeGreaterThan(0);
    // FR-4.21: the invitation, with Ask to work it and Decline.
    const invitation = screen.getByRole('region', { name: 'Your invitation' });
    expect(within(invitation).getByRole('link', { name: 'Ask to work it' })).toBeInTheDocument();
    await expectNoAxeViolations(container);
  });
});

describe('event invitations (FR-4.20, FR-4.21)', () => {
  it('the event’s managers invite members and new people, and see who answered', async () => {
    const api = fakeApi({
      ...signedInAs(owner),
      [`GET /api/v1/events/${TEST_EVENT_ID}`]: json({
        event: eventDetail({
          myRoles: ['owner'],
          visibility: 'invite',
          ownerGroup: null,
          visibleGroup: null,
          permissions: OWNER_PERMISSIONS,
        }),
      }),
      [`GET /api/v1/events/${TEST_EVENT_ID}/invitations`]: json({
        invitations: [
          {
            id: 'inv-1',
            email: 'parker@example.org',
            person: { id: 'u2', fullName: 'Parker Operator', callsign: 'N2OPA' },
            newMember: false,
            status: 'invited',
            invitedBy: 'Ellis Eventadmin',
            createdAt: '2026-12-17T00:00:00.000Z',
          },
          {
            id: 'inv-2',
            email: 'newcomer@example.org',
            person: null,
            newMember: true,
            status: 'invited',
            invitedBy: 'Ellis Eventadmin',
            createdAt: '2026-12-17T00:00:00.000Z',
          },
        ],
      }),
      [`POST /api/v1/events/${TEST_EVENT_ID}/invitations`]: json({ members: 1, newPeople: 1 }, 201),
    });
    const { container } = renderApp(`/events/${TEST_EVENT_ID}/invitations`);
    const table = await screen.findByRole('table', { name: /Invitations to work/ });
    expect(table).toHaveTextContent('N2OPA');
    expect(table).toHaveTextContent('Not a member yet');
    await expectNoAxeViolations(container);
    const user = userEvent.setup();
    await user.type(
      screen.getByLabelText('Callsigns or email addresses'),
      'N3OPB\nfriend@example.org',
    );
    await user.click(screen.getByRole('button', { name: 'Send invitations' }));
    expect(await screen.findByText(/Invited 1 member and 1 new person/)).toBeInTheDocument();
    expect(bodyOf(api, 'POST', `/api/v1/events/${TEST_EVENT_ID}/invitations`)).toEqual({
      people: ['N3OPB', 'friend@example.org'],
    });
  });
});

describe('event types (FR-4.13)', () => {
  it('Administrators add and retire event types', async () => {
    const api = fakeApi({
      ...signedInAs(testUser({ isAdmin: true })),
      'GET /api/v1/event-types': json(EVENT_TYPES),
      'POST /api/v1/event-types': json({ id: 'new' }, 201),
      'PATCH /api/v1/event-types/0198a000-0000-7000-8000-0000000000f2': json({ ok: true }),
    });
    const { container } = renderApp('/admin/event-types');
    const list = await screen.findByRole('list', { name: 'Event types' });
    await expectNoAxeViolations(container);
    const user = userEvent.setup();
    await user.type(screen.getByLabelText('New event type'), 'Regatta');
    await user.click(screen.getByRole('button', { name: 'Add event type' }));
    await waitFor(() =>
      expect(bodyOf(api, 'POST', '/api/v1/event-types')).toEqual({ name: 'Regatta' }),
    );
    await user.click(within(list).getByRole('button', { name: 'Retire Parade' }));
    await waitFor(() =>
      expect(
        bodyOf(api, 'PATCH', '/api/v1/event-types/0198a000-0000-7000-8000-0000000000f2'),
      ).toEqual({ archived: true }),
    );
  });
});

describe('event lists (FR-4.20)', () => {
  it('marks invitations and Invite only events', async () => {
    fakeApi({
      ...signedInAs(testUser()),
      'GET /api/v1/events': json({
        events: [
          eventSummary({
            invited: true,
            assigned: false,
            distanceKm: null,
            openPositions: 0,
            gearNeeded: [],
            visibility: 'invite',
            ownerGroup: null,
            visibleGroup: null,
            name: 'Coastal Exercise',
            county: 'Larimer County',
          }),
        ],
      }),
    });
    renderApp('/events/search');
    const list = await screen.findByRole('list', { name: 'Events' });
    expect(list).toHaveTextContent('Invited');
    expect(list).toHaveTextContent('Invite only');
    expect(list).toHaveTextContent('Foot race · Larimer County, Colorado, US');
  });
});
