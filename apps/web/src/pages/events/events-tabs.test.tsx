import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { expectNoAxeViolations } from '../../test/axe.ts';
import { eventSummary } from '../../test/event-fixtures.ts';
import { fakeApi, json, signedInAs, testUser } from '../../test/fake-api.ts';
import { renderApp } from '../../test/render-app.tsx';

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

const PAST = eventSummary({
  id: 'past',
  name: 'Harbour Lights Parade',
  startDate: '2020-05-01',
  endDate: '2020-05-01',
  assigned: true,
});

describe('the Events page’s tabs (FR-19.5, FR-19.6)', () => {
  it('FR-19.5 opens on My Events when the member has upcoming events', async () => {
    const api = fakeApi({
      ...signedInAs(testUser()),
      'GET /api/v1/events': json({ events: [eventSummary({ assigned: true }), PAST] }),
      'GET /api/v1/events/transfer-offers': json({ offers: [] }),
    });
    const { router, container } = renderApp('/events');
    await waitFor(() => expect(router.state.location.pathname).toBe('/events/mine'));
    expect(api.mock.calls.some(([url]) => String(url).endsWith('/api/v1/events?mine=true'))).toBe(
      true,
    );
    const tabs = await screen.findByRole('group', { name: 'Events sections' });
    await waitFor(() =>
      expect(within(tabs).getByRole('link', { name: /My Events/ })).toHaveAttribute(
        'aria-current',
        'page',
      ),
    );
    expect(within(tabs).getByRole('link', { name: /Calendar/ })).toBeInTheDocument();
    expect(within(tabs).getByRole('link', { name: /Event Search/ })).toBeInTheDocument();
    // FR-19.6: what connects the member to each event; past events are folded away.
    const upcoming = await screen.findByRole('list', { name: 'Upcoming events' });
    expect(upcoming).toHaveTextContent('Ridgeline 100K');
    expect(upcoming).toHaveTextContent('You’re assigned');
    expect(upcoming).not.toHaveTextContent('Harbour Lights Parade');
    expect(screen.getByText('Past events (1)')).toBeInTheDocument();
    // Only Event Administrators create events.
    expect(screen.queryByRole('link', { name: 'New event' })).toBeNull();
    await expectNoAxeViolations(container);
  });

  it('FR-19.5 opens on Event Search for a member with no upcoming events of their own', async () => {
    fakeApi({
      ...signedInAs(testUser()),
      'GET /api/v1/events': json({ events: [PAST] }),
      'GET /api/v1/profile': json({ profile: null }),
    });
    const { router } = renderApp('/events');
    await waitFor(() => expect(router.state.location.pathname).toBe('/events/search'));
  });

  it('FR-19.5 an old search address keeps its filters', async () => {
    fakeApi({
      ...signedInAs(testUser()),
      'GET /api/v1/events': json({ events: [] }),
      'GET /api/v1/profile': json({ profile: null }),
    });
    const { router } = renderApp('/events?open=true');
    await waitFor(() => expect(router.state.location.pathname).toBe('/events/search'));
    expect(router.state.location.search).toBe('?open=true');
  });

  it('FR-19.6 says what connects the member: requested, invited, coordinating', async () => {
    fakeApi({
      ...signedInAs(testUser({ isEventAdmin: true })),
      'GET /api/v1/events': json({
        events: [
          eventSummary({
            id: 'a',
            name: 'Asked',
            myRequest: { status: 'pending', availability: 'available' },
          }),
          eventSummary({ id: 'b', name: 'Invited event', invited: true }),
          eventSummary({ id: 'c', name: 'Coordinated', myRoles: ['coordinator'] }),
        ],
      }),
      'GET /api/v1/events/transfer-offers': json({ offers: [] }),
      'GET /api/v1/events/archived': json({ events: [] }),
    });
    renderApp('/events/mine');
    const list = await screen.findByRole('list', { name: 'Upcoming events' });
    const item = (name: string) => within(list).getByText(name).closest('li')!;
    expect(item('Asked')).toHaveTextContent('You asked to work this');
    expect(item('Invited event')).toHaveTextContent('Invited');
    expect(item('Coordinated')).toHaveTextContent('You coordinate');
    expect(screen.getByRole('link', { name: 'New event' })).toBeInTheDocument();
  });
});

describe('changing an event’s status where it is shown (FR-4.24)', () => {
  it('FR-4.24 the Event Administrator chooses a new status on My Events; cancelling asks first', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const api = fakeApi({
      ...signedInAs(testUser({ isEventAdmin: true })),
      'GET /api/v1/events': json({
        events: [eventSummary({ myRoles: ['owner'], status: 'planned' })],
      }),
      'GET /api/v1/events/transfer-offers': json({ offers: [] }),
      [`PUT /api/v1/events/${eventSummary().id}/status`]: json({ ok: true }),
    });
    const { container } = renderApp('/events/mine');
    const list = await screen.findByRole('list', { name: 'Upcoming events' });
    const status = within(list).getByRole('button', { name: /Planned \(change the status/ });
    await userEvent.click(status);
    expect(status).toHaveAttribute('aria-expanded', 'true');
    await expectNoAxeViolations(container);
    await userEvent.click(screen.getByRole('button', { name: 'Cancelled' }));
    expect(confirm).toHaveBeenCalled();
    expect(api.mock.calls.some(([url]) => String(url).endsWith('/status'))).toBe(false);

    await userEvent.click(screen.getByRole('button', { name: 'Open for requests' }));
    await waitFor(() => {
      const sent = api.mock.calls.find(([url]) => String(url).endsWith('/status'));
      expect(JSON.parse(String(sent?.[1]?.body))).toEqual({ status: 'open' });
    });
  });

  it('FR-4.24 a Coordinator can’t cancel; operators see a plain tag', async () => {
    fakeApi({
      ...signedInAs(testUser({ coordinatorEventIds: [eventSummary().id] })),
      'GET /api/v1/events': json({ events: [eventSummary({ myRoles: ['coordinator'] })] }),
      'GET /api/v1/events/transfer-offers': json({ offers: [] }),
    });
    const { unmount } = renderApp('/events/mine');
    const list = await screen.findByRole('list', { name: 'Upcoming events' });
    await userEvent.click(within(list).getByRole('button', { name: /change the status/ }));
    expect(screen.queryByRole('button', { name: 'Cancelled' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Staffed' })).toBeInTheDocument();
    unmount();

    fakeApi({
      ...signedInAs(testUser()),
      'GET /api/v1/events': json({ events: [eventSummary({ assigned: true })] }),
      'GET /api/v1/events/transfer-offers': json({ offers: [] }),
    });
    renderApp('/events/mine');
    await screen.findByRole('list', { name: 'Upcoming events' });
    expect(screen.queryByRole('button', { name: /change the status/ })).toBeNull();
  });
});
