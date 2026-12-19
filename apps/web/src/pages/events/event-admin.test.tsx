import type { EventAdminStatus, EventDetail, EventSummary } from '@hamcomms/shared';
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
const OTHER_ADMIN = '0198a000-0000-7000-8000-0000000000e2';

const summary: EventSummary = {
  id: EVENT_ID,
  name: 'Ridgeline 100K',
  startDate: '2027-06-14',
  endDate: '2027-06-14',
  timeZone: 'America/Denver',
  venue: 'Ridgeline Trailhead',
  status: 'open',
  stationCount: 1,
  slotCount: 2,
  myRoles: ['owner'],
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
    trackingMethod: null,
    archived: false,
    owner: { id: 'user-1', fullName: 'Parker Operator', callsign: 'N2OPA' },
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
      manage: true,
      administer: true,
      linkOrganizers: true,
      archive: true,
      transfer: true,
      suspend: false,
      viewStaffing: true,
      viewTeam: true,
    },
    ...overrides,
  };
}

const status = (overrides: Partial<EventAdminStatus> = {}): EventAdminStatus => ({
  held: false,
  active: false,
  twoStepOn: true,
  agreement: {
    version: 1,
    body: '<h2>Use volunteers’ details only for your events</h2><p>Keep them safe.</p>',
    publishedAt: '2026-12-16T00:00:00.000Z',
  },
  acceptedVersion: null,
  ownedEventCount: 0,
  ...overrides,
});

const operatorsOk = {
  'GET /api/v1/operators': json({ operators: [] }),
  'GET /api/v1/events/transfer-offers': json({ offers: [] }),
};

describe('becoming an Event Administrator (FR-1.14)', () => {
  it('FR-1.14 asks for two-step sign-in first', async () => {
    fakeApi({
      ...signedInAs(testUser()),
      'GET /api/v1/event-admin': json(status({ twoStepOn: false })),
    });
    const { container } = renderApp('/profile/event-admin');
    expect(await screen.findByText(/Set up two-step sign-in first/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('checkbox', { name: /accept the Event Administrator/ }));
    expect(screen.getByRole('button', { name: 'Become an Event Administrator' })).toBeDisabled();
    await expectNoAxeViolations(container);
  });

  it('FR-1.14 FR-1.15 accepting the agreement upgrades the account', async () => {
    const upgraded = testUser({ isEventAdmin: true });
    const api = fakeApi({
      ...signedInAs(testUser()),
      'GET /api/v1/event-admin': json(status()),
      'POST /api/v1/event-admin': json({ user: upgraded }),
      'GET /api/v1/events': json({ events: [] }),
      ...operatorsOk,
    });
    const { router } = renderApp('/profile/event-admin');
    expect(
      await screen.findByRole('article', { name: /Event Administrator agreement, version 1/ }),
    ).toHaveTextContent('Keep them safe.');
    const become = screen.getByRole('button', { name: 'Become an Event Administrator' });
    expect(become).toBeDisabled();
    await userEvent.click(screen.getByRole('checkbox', { name: /accept the Event Administrator/ }));
    await userEvent.click(become);
    await waitFor(() => expect(router.state.location.pathname).toBe('/events/mine'));
    const sent = api.mock.calls.find(
      ([url, init]) => String(url).endsWith('/api/v1/event-admin') && init?.method === 'POST',
    );
    expect(JSON.parse(String(sent?.[1]?.body))).toEqual({ agreementVersion: 1, accept: true });
    expect(await screen.findByRole('link', { name: 'New event' })).toBeInTheDocument();
  });

  it('FR-1.21 an Administrator, who has the rights already, isn’t offered the upgrade', async () => {
    fakeApi({
      ...signedInAs(testUser({ isAdmin: true, isEventAdmin: true })),
      'GET /api/v1/event-admin': json(status({ held: false, active: true, ownedEventCount: 2 })),
      'GET /api/v1/profile': json({ error: { code: 'NOT_FOUND', message: 'Not found' } }, 404),
      'GET /api/v1/settings': json({ tshirtSizes: [] }),
    });
    const { unmount } = renderApp('/profile');
    const card = await screen.findByRole('region', { name: 'Event Administrator' });
    expect(
      await within(card).findByText(/already have every Event Administrator right/),
    ).toBeInTheDocument();
    expect(
      within(card).getByRole('link', { name: 'Event Administrator role' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Become an Event Administrator' })).toBeNull();
    unmount();

    renderApp('/profile/event-admin');
    expect(await screen.findByText(/nothing to upgrade/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Become an Event Administrator' })).toBeNull();
    expect(screen.queryByRole('article', { name: /agreement/ })).toBeNull();
  });

  it('FR-1.21 an operator without the role is offered it; an Event Administrator isn’t', async () => {
    fakeApi({
      ...signedInAs(testUser()),
      'GET /api/v1/event-admin': json(status()),
      'GET /api/v1/profile': json({ error: { code: 'NOT_FOUND', message: 'Not found' } }, 404),
      'GET /api/v1/settings': json({ tshirtSizes: [] }),
    });
    const { unmount } = renderApp('/profile');
    expect(
      await screen.findByRole('link', { name: 'Become an Event Administrator' }),
    ).toBeInTheDocument();
    unmount();

    fakeApi({
      ...signedInAs(testUser({ isEventAdmin: true })),
      'GET /api/v1/event-admin': json(status({ held: true, active: true, acceptedVersion: 1 })),
      'GET /api/v1/profile': json({ error: { code: 'NOT_FOUND', message: 'Not found' } }, 404),
      'GET /api/v1/settings': json({ tshirtSizes: [] }),
    });
    renderApp('/profile');
    expect(await screen.findByText(/You are an Event Administrator\./)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Event Administrator role' })).toBeInTheDocument();
  });

  it('FR-1.15 asks an Event Administrator to accept a new version', async () => {
    fakeApi({
      ...signedInAs(testUser({ agreementNeeded: true })),
      'GET /api/v1/event-admin': json(
        status({
          held: true,
          acceptedVersion: 1,
          agreement: { ...status().agreement, version: 2 },
        }),
      ),
    });
    renderApp('/profile/event-admin');
    expect(
      await screen.findByRole('button', { name: 'Accept the new version' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Agreement to accept' })).toBeInTheDocument();
  });
});

describe('My Events (FR-19.6)', () => {
  it('FR-4.16 FR-19.6 lists the events you run and offers to accept', async () => {
    const api = fakeApi({
      ...signedInAs(testUser({ isEventAdmin: true, ownedEventIds: [EVENT_ID] })),
      'GET /api/v1/events': json({ events: [summary] }),
      'GET /api/v1/events/transfer-offers': json({
        offers: [
          {
            id: 'offer-1',
            event: { id: 'canyon', name: 'Canyon Rim 50', startDate: '2027-09-18' },
            offeredBy: 'Rowan Eventadmin',
            createdAt: '2026-12-17T00:00:00.000Z',
          },
        ],
      }),
      'POST /api/v1/events/canyon/transfer/accept': json({ ok: true }),
    });
    const { container } = renderApp('/events/mine');
    const run = await screen.findByRole('list', { name: 'Upcoming events' });
    expect(within(run).getByText('Ridgeline 100K')).toBeInTheDocument();
    expect(run).toHaveTextContent('You run this');
    const offers = await screen.findByRole('list', { name: 'Events offered to you' });
    expect(offers).toHaveTextContent('Rowan Eventadmin');
    await expectNoAxeViolations(container);
    await userEvent.click(within(offers).getByRole('button', { name: 'Accept Canyon Rim 50' }));
    await waitFor(() =>
      expect(
        api.mock.calls.some(([url]) =>
          String(url).endsWith('/api/v1/events/canyon/transfer/accept'),
        ),
      ).toBe(true),
    );
  });
});

describe('the event’s Event Administrator and Administrators (FR-4.16, FR-4.17, FR-1.17)', () => {
  it('FR-4.16 the owner offers the event to another Event Administrator', async () => {
    const api = fakeApi({
      ...signedInAs(testUser({ isEventAdmin: true, ownedEventIds: [EVENT_ID] })),
      [`GET /api/v1/events/${EVENT_ID}`]: json({ event: event() }),
      [`GET /api/v1/events/${EVENT_ID}/transfer-candidates`]: json({
        candidates: [{ id: OTHER_ADMIN, fullName: 'Rowan Eventadmin', callsign: 'N2EVB' }],
      }),
      [`PUT /api/v1/events/${EVENT_ID}/transfer`]: json({ ok: true }),
      ...operatorsOk,
      [`GET /api/v1/events/${EVENT_ID}/organizer-accounts`]: json({ accounts: [] }),
    });
    renderApp(`/events/${EVENT_ID}`);
    expect(await screen.findByText('Event Administrator', { selector: 'dt' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Transfer event' }));
    const form = screen.getByRole('form', { name: 'Transfer event' });
    await waitFor(() =>
      expect(
        within(form).getByRole('option', { name: 'N2EVB – Rowan Eventadmin' }),
      ).toBeInTheDocument(),
    );
    await userEvent.selectOptions(within(form).getByLabelText('Offer it to'), OTHER_ADMIN);
    await userEvent.click(within(form).getByRole('button', { name: 'Send offer' }));
    await waitFor(() => {
      const sent = api.mock.calls.find(
        ([url, init]) =>
          String(url).endsWith(`/events/${EVENT_ID}/transfer`) && init?.method === 'PUT',
      );
      expect(JSON.parse(String(sent?.[1]?.body))).toEqual({ toUserId: OTHER_ADMIN });
    });
  });

  it('FR-4.17 FR-1.19 an Administrator sees the event read-only and can suspend it', async () => {
    const api = fakeApi({
      ...signedInAs(testUser({ isAdmin: true })),
      [`GET /api/v1/events/${EVENT_ID}`]: json({
        event: event({
          myRoles: [],
          permissions: {
            manage: false,
            administer: false,
            linkOrganizers: false,
            archive: false,
            transfer: true,
            suspend: true,
            viewStaffing: true,
            viewTeam: true,
          },
        }),
      }),
      [`PUT /api/v1/events/${EVENT_ID}/suspension`]: json({ ok: true }),
    });
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    renderApp(`/events/${EVENT_ID}`);
    const form = await screen.findByRole('form', { name: 'Suspend event' });
    expect(screen.queryByRole('button', { name: 'Edit details' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Delete event' })).not.toBeInTheDocument();
    await userEvent.type(within(form).getByLabelText('Reason'), 'Duplicate listing.');
    await userEvent.click(within(form).getByRole('button', { name: 'Suspend event' }));
    await waitFor(() => {
      const sent = api.mock.calls.find(([url]) => String(url).endsWith('/suspension'));
      expect(JSON.parse(String(sent?.[1]?.body))).toEqual({ reason: 'Duplicate listing.' });
    });
  });

  it('FR-1.17 FR-4.17 tells managers when the event is suspended or has no owner', async () => {
    fakeApi({
      ...signedInAs(testUser({ coordinatorEventIds: [EVENT_ID] })),
      [`GET /api/v1/events/${EVENT_ID}`]: json({
        event: event({
          myRoles: ['coordinator'],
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
          suspended: true,
          suspension: { at: '2026-12-17T00:00:00.000Z', reason: 'Duplicate listing.' },
          permissions: {
            ...event().permissions,
            manage: false,
            administer: false,
            transfer: false,
          },
        }),
      }),
    });
    renderApp(`/events/${EVENT_ID}`);
    expect(await screen.findByText(/Reason: Duplicate listing\./)).toBeInTheDocument();
    expect(screen.getByText(/has no Event Administrator/)).toBeInTheDocument();
  });
});

describe('navigation for each role', () => {
  it('FR-22.11 Event Administrators’ Manage page has Invitations, Operators, records and the guide', async () => {
    fakeApi({
      ...signedInAs(testUser({ isEventAdmin: true, ownedEventIds: [EVENT_ID] })),
      'GET /api/v1/assignments/mine': json({ assignments: [] }),
      'GET /api/v1/requests/mine': json({ requests: [] }),
    });
    const { container } = renderApp('/manage');
    expect(await screen.findByRole('heading', { level: 1, name: 'Manage' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Invitations' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Operators' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'User guide' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Events I manage' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Users' })).not.toBeInTheDocument();
    await expectNoAxeViolations(container);
  });
});
