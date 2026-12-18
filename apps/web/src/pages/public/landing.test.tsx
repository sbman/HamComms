import type { PublicEventSummary } from '@hamcomms/shared';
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

const summaries: PublicEventSummary[] = [
  {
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
  },
  {
    key: 'e2',
    eventTypeName: 'Parade',
    countryCode: 'CA',
    regionName: 'British Columbia',
    county: 'Metro Vancouver',
    month: '2027-10',
    days: 2,
    stationCount: 0,
    positions: 0,
    openPositions: 0,
    gearNeeded: [],
    requestsOpen: false,
  },
];

describe('the public landing page (FR-20.1–FR-20.5)', () => {
  it('FR-20.1 FR-20.2 FR-20.5 explains HamComms and lists summaries, each inviting the visitor to volunteer', async () => {
    fakeApi({ ...signedInAs(null), 'GET /api/v1/public/events': json({ events: summaries }) });
    const { container } = renderApp('/');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Radio volunteers for public events' }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'Request an invitation' })[0]).toHaveAttribute(
      'href',
      '/request-invitation',
    );
    expect(screen.getAllByRole('link', { name: 'Sign in' })[0]).toHaveAttribute('href', '/login');
    const list = within(await screen.findByRole('list', { name: 'Upcoming events' }));
    const [race] = list.getAllByRole('listitem');
    expect(
      within(race!).getByText('Clear Creek County, Colorado, United States'),
    ).toBeInTheDocument();
    expect(within(race!).getByText(/June 2027 · 1 day/)).toBeInTheDocument();
    expect(within(race!).getByText(/7 stations · 14 positions · 5 open/)).toBeInTheDocument();
    expect(within(race!).getByText('Requests open')).toBeInTheDocument();
    expect(
      within(race!).getByRole('link', {
        name: 'Request an invitation to volunteer for this foot race in Clear Creek County, Colorado, United States',
      }),
    ).toBeInTheDocument();
    await expectNoAxeViolations(container);
  });

  it('FR-20.4 filters by region, type and gear from what is listed', async () => {
    const api = fakeApi({
      ...signedInAs(null),
      'GET /api/v1/public/events': json({ events: summaries }),
    });
    const user = userEvent.setup();
    renderApp('/');
    await screen.findByRole('list', { name: 'Upcoming events' });
    await user.selectOptions(screen.getByLabelText('Type'), 'Parade');
    await user.selectOptions(screen.getByLabelText('Gear needed'), 'Generator');
    await waitFor(() =>
      expect(String(api.mock.calls.at(-1)?.[0])).toContain('type=Parade&gear=Generator'),
    );
  });

  it('members go straight to Mine', async () => {
    fakeApi({ ...signedInAs(testUser()), 'GET /api/v1/requests/mine': json({ requests: [] }) });
    renderApp('/');
    expect(await screen.findByRole('heading', { level: 1, name: 'Mine' })).toBeInTheDocument();
  });
});
