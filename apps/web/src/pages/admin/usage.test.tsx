import type { UsageReport } from '@hamcomms/shared';
import { screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { expectNoAxeViolations } from '../../test/axe.ts';
import { fakeApi, json, signedInAs, testUser } from '../../test/fake-api.ts';
import { renderApp } from '../../test/render-app.tsx';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const GB = 1024 ** 3;
const report: UsageReport = {
  measuredAt: '2026-12-18T15:00:00Z',
  warnPercent: 80,
  figures: [
    {
      key: 'database',
      label: 'Database',
      unit: 'bytes',
      used: 3 * GB,
      limit: 15 * GB,
      percent: 20,
      warning: false,
      note: 'The whole database as PostgreSQL measures it, indexes included.',
    },
    {
      key: 'storage',
      label: 'File storage (uploads and backups)',
      unit: 'bytes',
      used: 8.5 * GB,
      limit: 10 * GB,
      percent: 85,
      warning: true,
    },
    {
      key: 'emails',
      label: 'Emails sent this month',
      unit: 'count',
      used: 1234,
      limit: null,
      percent: null,
      warning: false,
      note: "No limit set: enter your email provider's monthly limit in Settings.",
    },
  ],
  counts: { members: 42, events: 7, groups: 3 },
  r2: { configured: false, available: false },
};

describe('Usage (FR-16.5–FR-16.7)', () => {
  it('FR-16.5 FR-16.6 shows each figure against its limit, with the warning past the level', async () => {
    fakeApi({
      ...signedInAs(testUser({ isAdmin: true })),
      'GET /api/v1/admin/usage': json(report),
    });
    const { container } = renderApp('/admin/usage');
    const list = await screen.findByRole('list', { name: 'Usage figures' });
    const [database, storage, emails] = within(list).getAllByRole('listitem');
    expect(database).toHaveTextContent('3.0 GB of 15 GB (20%)');
    expect(within(database!).getByRole('meter', { name: 'Database' })).toHaveAttribute(
      'aria-valuenow',
      '20',
    );
    expect(storage).toHaveTextContent('8.5 GB of 10 GB (85%)');
    expect(storage).toHaveTextContent('Past the warning level (80%)');
    // Without a limit: the amount, no meter, and a hint to set one.
    expect(emails).toHaveTextContent('1,234');
    expect(within(emails!).queryByRole('meter')).not.toBeInTheDocument();
    expect(emails).toHaveTextContent('No limit set');
    expect(screen.getByText(/Not configured\. With a read-only Cloudflare/)).toBeInTheDocument();
    expect(
      screen.getByText(/42 members · 7 events \(not archived\) · 3 groups/),
    ).toBeInTheDocument();
    await expectNoAxeViolations(container);
  });

  it('FR-16.7 says when Cloudflare couldn’t be read', async () => {
    fakeApi({
      ...signedInAs(testUser({ isAdmin: true })),
      'GET /api/v1/admin/usage': json({
        ...report,
        r2: { configured: true, available: false, note: 'Cloudflare answered 503.' },
      }),
    });
    renderApp('/admin/usage');
    expect(
      await screen.findByText(/Cloudflare couldn’t be read just now: Cloudflare answered 503\./),
    ).toBeInTheDocument();
  });

  it('FR-16.5 is only for Administrators', async () => {
    fakeApi({ ...signedInAs(testUser({ isEventAdmin: true })) });
    renderApp('/admin/usage');
    expect(
      await screen.findByText("Your role doesn't include access to this page."),
    ).toBeInTheDocument();
  });
});
