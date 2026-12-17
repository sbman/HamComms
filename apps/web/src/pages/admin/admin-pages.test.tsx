import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { expectNoAxeViolations } from '../../test/axe.ts';
import { fakeApi, json, signedInAs, testUser } from '../../test/fake-api.ts';
import { renderApp } from '../../test/render-app.tsx';

afterEach(() => {
  vi.unstubAllGlobals();
});

const admin = testUser({ isAdmin: true, fullName: 'Avery Admin', callsign: 'N0ADM' });
const categoryList = [
  {
    id: 'c-hf',
    name: 'HF radio',
    icon: 'base-station-rig',
    isRadio: true,
    sortOrder: 10,
    archived: false,
  },
  { id: 'c-bat', name: 'Battery', icon: 'battery', isRadio: false, sortOrder: 20, archived: false },
  { id: 'c-old', name: 'Pagers', icon: null, isRadio: false, sortOrder: 30, archived: true },
];

describe('operator directory (FR-8.5)', () => {
  const operators = [
    {
      id: 'op1',
      callsign: 'N2HF',
      fullName: 'Hal Frequency',
      email: 'hal@example.org',
      mobilePhone: '(555) 010-0102',
      tshirtSize: 'L',
      active: true,
      gear: [
        { categoryId: 'c-hf', categoryName: 'HF radio', icon: 'base-station-rig', quantity: 1 },
      ],
    },
  ];

  it('lists operators with gear, and filters by gear category', async () => {
    const api = fakeApi({
      ...signedInAs(admin),
      'GET /api/v1/gear-categories': json({ categories: categoryList.slice(0, 2) }),
      'GET /api/v1/operators': json({ operators }),
    });
    const { container, router } = renderApp('/admin/operators');

    const table = await screen.findByRole('table', { name: 'Operators' });
    expect(within(table).getByRole('link', { name: 'N2HF' })).toHaveAttribute(
      'href',
      '/admin/operators/op1',
    );
    expect(within(table).getByText('HF radio')).toHaveClass('sr-only');

    await userEvent.selectOptions(screen.getByLabelText('Has gear'), 'HF radio');

    expect(router.state.location.search).toBe('?category=c-hf');
    expect(api.mock.calls.some(([url]) => String(url).includes('categoryId=c-hf'))).toBe(true);
    await expectNoAxeViolations(container);
  });

  it('is only for Administrators', async () => {
    fakeApi(signedInAs(testUser({ coordinatorEventIds: ['r1'] })));
    renderApp('/admin/operators');

    expect(await screen.findByText('Not available')).toBeInTheDocument();
  });
});

describe('gear categories (FR-8.6)', () => {
  it('moves, re-icons and retires categories', async () => {
    const api = fakeApi({
      ...signedInAs(admin),
      'GET /api/v1/gear-categories': json({ categories: categoryList }),
      'POST /api/v1/gear-categories/order': json({ ok: true }),
      'PATCH /api/v1/gear-categories/c-bat': json({ ok: true }),
    });
    const { container } = renderApp('/admin/gear-categories');

    await userEvent.click(await screen.findByRole('button', { name: 'Move Battery up' }));
    const order = api.mock.calls.find(([url]) => String(url).endsWith('/order'));
    expect(JSON.parse(String(order?.[1]?.body))).toEqual({ ids: ['c-bat', 'c-hf', 'c-old'] });

    const batteryRow = screen.getByRole('button', { name: 'Retire Battery' }).closest('li')!;
    await userEvent.selectOptions(within(batteryRow).getByLabelText('Icon'), 'Solar panel');
    await userEvent.click(within(batteryRow).getByRole('button', { name: 'Radio Battery' }));
    await userEvent.click(within(batteryRow).getByRole('button', { name: 'Retire Battery' }));
    const patches = api.mock.calls
      .filter(([url, init]) => String(url).endsWith('/c-bat') && init?.method === 'PATCH')
      .map(([, init]) => JSON.parse(String(init?.body)));
    expect(patches).toEqual([{ icon: 'solar-panel' }, { isRadio: true }, { archived: true }]);

    expect(screen.getByRole('button', { name: 'Restore Pagers' })).toBeInTheDocument();
    await expectNoAxeViolations(container);
  });
});
