import type { PreviewOptions, SessionUser } from '@raceorg/shared';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { expectNoAxeViolations } from '../../test/axe.ts';
import { fakeApi, json, signedInAs, testUser } from '../../test/fake-api.ts';
import { renderApp } from '../../test/render-app.tsx';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const RACE = '0198a000-0000-7000-8000-0000000000a1';
const admin = testUser({ isAdmin: true, fullName: 'Avery Admin', callsign: 'N0ADM' });
const options: PreviewOptions = {
  races: [{ id: RACE, name: 'Ridgeline 100K', startDate: '2027-06-14' }],
  sampleAvailable: true,
};
const previewing = (overrides: Partial<SessionUser['preview']> = {}): SessionUser =>
  testUser({
    ...admin,
    isAdmin: false,
    coordinatorRaceIds: [RACE],
    preview: {
      role: 'coordinator',
      data: 'live',
      raceId: RACE,
      raceName: 'Ridgeline 100K',
      administrator: { fullName: 'Avery Admin', callsign: 'N0ADM' },
      ...overrides,
    },
  });
const mineHandlers = {
  'GET /api/v1/assignments/mine': json({ assignments: [] }),
  'GET /api/v1/requests/mine': json({ requests: [] }),
};

describe('role preview (FR-1.13)', () => {
  it('FR-1.13 an Administrator starts a live Race Coordinator preview for a race', async () => {
    const sent: unknown[] = [];
    fakeApi({
      ...signedInAs(admin),
      ...mineHandlers,
      'GET /api/v1/preview/options': json(options),
      'POST /api/v1/preview': (body) => {
        sent.push(body);
        return Response.json({ user: previewing() });
      },
    });
    const user = userEvent.setup();
    const { container, router } = renderApp('/admin/preview');

    await screen.findByRole('heading', { name: 'Role preview' });
    await user.selectOptions(screen.getByLabelText('Role'), 'coordinator');
    await user.click(screen.getByRole('button', { name: 'Start preview' }));
    expect(await screen.findByText('Choose a race.')).toBeInTheDocument();
    expect(sent).toHaveLength(0);

    await user.selectOptions(screen.getByLabelText('Race'), RACE);
    await expectNoAxeViolations(container);
    await user.click(screen.getByRole('button', { name: 'Start preview' }));

    expect(await screen.findByRole('region', { name: 'Role preview' })).toHaveTextContent(
      'Preview: Race Coordinator of Ridgeline 100K · Live data · read-only',
    );
    expect(sent).toEqual([{ role: 'coordinator', data: 'live', raceId: RACE }]);
    expect(router.state.location.pathname).toBe('/mine');
  });

  it('FR-1.13 the Administrator role can only be previewed with sample data', async () => {
    const sent: unknown[] = [];
    fakeApi({
      ...signedInAs(admin),
      ...mineHandlers,
      'GET /api/v1/preview/options': json(options),
      'POST /api/v1/preview': (body) => {
        sent.push(body);
        return Response.json({
          user: previewing({ role: 'admin', data: 'sample', raceId: null, raceName: null }),
        });
      },
    });
    const user = userEvent.setup();
    renderApp('/admin/preview');

    await user.selectOptions(await screen.findByLabelText('Role'), 'admin');
    const data = screen.getByLabelText('Data');
    expect([...(data as HTMLSelectElement).options].map((o) => o.text)).toEqual(['Sample data']);
    expect(screen.queryByLabelText('Race')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Start preview' }));
    await screen.findByRole('region', { name: 'Role preview' });
    expect(sent).toEqual([{ role: 'admin', data: 'sample', raceId: null }]);
  });

  it('FR-1.13 the banner shows on every page and ends the preview', async () => {
    let ended = false;
    fakeApi({
      ...signedInAs(previewing({ role: 'operator', data: 'sample', raceId: null, raceName: null })),
      ...mineHandlers,
      'GET /api/v1/preview/options': json(options),
      'DELETE /api/v1/preview': () => {
        ended = true;
        return Response.json({ user: admin });
      },
    });
    const user = userEvent.setup();
    const { container, router } = renderApp('/mine');

    const banner = await screen.findByRole('region', { name: 'Role preview' });
    expect(banner).toHaveTextContent('Preview: Operator · Sample data · read-only');
    await expectNoAxeViolations(container);
    // Administration links are hidden, as they are for a real Operator.
    expect(screen.queryByRole('link', { name: 'Users' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'End preview' }));
    expect(ended).toBe(true);
    expect(await screen.findByRole('heading', { name: 'Role preview' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Role preview' })).not.toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/admin/preview');
  });

  it('FR-1.13 other roles cannot open the preview page', async () => {
    fakeApi({ ...signedInAs(testUser({ coordinatorRaceIds: [RACE] })) });
    renderApp('/admin/preview');
    expect(await screen.findByText('Not available')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Role preview' })).not.toBeInTheDocument();
  });
});
