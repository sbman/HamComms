import type {
  ArchiveList,
  AuditEntryView,
  OrganizationSettingsView,
  RaceDetail,
} from '@raceorg/shared';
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

const admin = testUser({ isAdmin: true });
const RACE = '0198a000-0000-7000-8000-0000000000a1';
const OLD = '0198a000-0000-7000-8000-0000000000a2';

describe('archive (FR-15)', () => {
  const archived: ArchiveList = {
    records: [
      {
        id: OLD,
        type: 'races',
        title: 'Canyon Rim 50',
        detail: 'Completed · Canyon Rim State Park',
        date: '2025-09-01',
        archivedAt: '2026-11-01T00:00:00.000Z',
      },
    ],
    total: 1,
    page: 1,
    pageSize: 25,
  };

  it('FR-15.7 FR-15.8 archives several completed races at once, after confirming', async () => {
    const sent: unknown[] = [];
    const urls: string[] = [];
    fakeApi({
      ...signedInAs(admin),
      'GET /api/v1/admin/archive/races-to-archive': (_b, init) => {
        urls.push(String((init as { url?: string }).url ?? ''));
        return Response.json({
          races: [
            {
              id: RACE,
              name: 'Desert Sky 50K',
              startDate: '2026-10-17',
              endDate: '2026-10-17',
              status: 'completed',
            },
            {
              id: OLD,
              name: 'Canyon Rim 50',
              startDate: '2025-09-01',
              endDate: '2025-09-01',
              status: 'completed',
            },
          ],
        });
      },
      'GET /api/v1/admin/archive': json({ records: [], total: 0, page: 1, pageSize: 25 }),
      'POST /api/v1/admin/archive': (body) => {
        sent.push(body);
        return Response.json({ changed: 2 });
      },
    });
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    const user = userEvent.setup();
    const { container } = renderApp('/admin/archive');
    await screen.findByRole('table', { name: 'Races that can be archived' });
    await expectNoAxeViolations(container);
    await user.click(screen.getByRole('button', { name: 'Select all listed' }));
    await user.click(screen.getByRole('button', { name: 'Archive selected (2)' }));
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining('Desert Sky 50K, Canyon Rim 50'));
    expect(await screen.findByText('2 races archived.')).toBeInTheDocument();
    expect(sent).toEqual([{ type: 'races', ids: [RACE, OLD], archived: true }]);
    void urls;
  });

  it('FR-15.4 searches archived records and unarchives one', async () => {
    const sent: unknown[] = [];
    const mock = fakeApi({
      ...signedInAs(admin),
      'GET /api/v1/admin/archive/races-to-archive': json({ races: [] }),
      'GET /api/v1/admin/archive': json(archived),
      'POST /api/v1/admin/archive': (body) => {
        sent.push(body);
        return Response.json({ changed: 1 });
      },
    });
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const user = userEvent.setup();
    renderApp('/admin/archive');
    const list = await screen.findByRole('list', { name: 'Archived races' });
    expect(within(list).getByRole('link', { name: 'Canyon Rim 50' })).toHaveAttribute(
      'href',
      `/races/${OLD}`,
    );
    await user.type(screen.getByLabelText('Search'), 'canyon');
    await user.click(screen.getByRole('button', { name: 'Search' }));
    expect(String(mock.mock.calls.at(-1)?.[0])).toContain(
      '/api/v1/admin/archive?type=races&q=canyon',
    );
    await user.click(screen.getByRole('button', { name: 'People' }));
    expect(String(mock.mock.calls.at(-1)?.[0])).toContain('type=users');
    await user.click(screen.getByRole('button', { name: 'Races' }));
    await user.click(await screen.findByRole('button', { name: 'Unarchive Canyon Rim 50' }));
    expect(await screen.findByText('Canyon Rim 50 unarchived.')).toBeInTheDocument();
    expect(sent).toEqual([{ type: 'races', ids: [OLD], archived: false }]);
  });

  it('FR-15.6 an archived race says it is read-only and offers Unarchive to Administrators', async () => {
    const race: RaceDetail = {
      id: OLD,
      name: 'Canyon Rim 50',
      startDate: '2025-09-01',
      endDate: '2025-09-01',
      timeZone: 'America/Denver',
      venue: null,
      status: 'completed',
      stationCount: 0,
      slotCount: 0,
      myRoles: [],
      myRequest: null,
      trackingSystem: null,
      archived: true,
      contacts: [],
      coordinators: [],
      organizers: [],
      permissions: {
        manage: false,
        administer: true,
        linkOrganizers: true,
        viewStaffing: false,
        viewTeam: true,
      },
    };
    fakeApi({
      ...signedInAs(admin),
      [`GET /api/v1/races/${OLD}`]: json({ race }),
      'GET /api/v1/users': json({ users: [] }),
    });
    renderApp(`/races/${OLD}`);
    expect(await screen.findByText(/This race is read-only\./)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Edit details' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Unarchive race' })).toBeInTheDocument();
  });
});

describe('audit log (FR-16.3)', () => {
  it('lists who did what, with the changes, and filters', async () => {
    const entries: AuditEntryView[] = [
      {
        id: 'e1',
        at: '2026-12-13T10:00:00.000Z',
        actor: 'Avery Admin (N0ADM)',
        action: 'update',
        entityType: 'race',
        entityId: RACE,
        label: 'Ridgeline 100K',
        changes: { venue: [null, 'Ridgeline Trailhead'], status: ['planned', 'open'] },
      },
    ];
    const mock = fakeApi({
      ...signedInAs(admin),
      'GET /api/v1/admin/audit': json({ entries, total: 1, page: 1, pageSize: 50 }),
    });
    const user = userEvent.setup();
    const { container } = renderApp('/admin/audit');
    const table = await screen.findByRole('table', { name: 'Audit log entries' });
    expect(within(table).getByRole('cell', { name: 'Changed race' })).toBeInTheDocument();
    expect(
      within(table).getByRole('cell', {
        name: 'venue: — → Ridgeline Trailhead; status: planned → open',
      }),
    ).toBeInTheDocument();
    await expectNoAxeViolations(container);
    await user.selectOptions(screen.getByLabelText('What'), 'race');
    await user.selectOptions(screen.getByLabelText('Action'), 'archive');
    expect(String(mock.mock.calls.at(-1)?.[0])).toContain('entityType=race&action=archive');
  });
});

describe('organization settings (NFR-3.5)', () => {
  const current: OrganizationSettingsView = {
    organizationName: 'RaceOrg',
    defaultTimeZone: 'UTC',
    tshirtSizes: ['S', 'M', 'L'],
    invitationExpiryDays: 7,
    sessionInactivityMinutes: 30,
    reportEditDays: 14,
    requireAdminMfa: false,
    hasLogo: false,
  };

  it('saves the settings, and offers the data exports', async () => {
    let sent: unknown;
    fakeApi({
      ...signedInAs(admin),
      'GET /api/v1/admin/settings': json(current),
      'PUT /api/v1/admin/settings': (body) => {
        sent = body;
        return Response.json({ ...current, ...(body as object) });
      },
    });
    const user = userEvent.setup();
    const { container } = renderApp('/admin/settings');
    const form = within(await screen.findByRole('form', { name: 'Organization settings' }));
    await expectNoAxeViolations(container);
    await user.clear(form.getByLabelText('Organization name'));
    await user.type(form.getByLabelText('Organization name'), 'County ARES');
    await user.clear(form.getByLabelText('T-shirt sizes'));
    await user.type(form.getByLabelText('T-shirt sizes'), 'S, M, L, XL');
    await user.clear(form.getByLabelText('Reports can be edited for (days)'));
    await user.type(form.getByLabelText('Reports can be edited for (days)'), '21');
    await user.click(form.getByRole('button', { name: 'Save settings' }));
    expect(await screen.findByText('Settings saved.')).toBeInTheDocument();
    expect(sent).toMatchObject({
      organizationName: 'County ARES',
      tshirtSizes: ['S', 'M', 'L', 'XL'],
      reportEditDays: 21,
    });
    expect(screen.getByRole('link', { name: 'Assignments CSV' })).toHaveAttribute(
      'href',
      '/api/v1/admin/export/assignments.csv',
    );
  });

  it('checks the numbers before saving', async () => {
    fakeApi({ ...signedInAs(admin), 'GET /api/v1/admin/settings': json(current) });
    const user = userEvent.setup();
    renderApp('/admin/settings');
    const form = within(await screen.findByRole('form', { name: 'Organization settings' }));
    await user.clear(form.getByLabelText('Invitations expire after (days)'));
    await user.type(form.getByLabelText('Invitations expire after (days)'), '400');
    await user.click(form.getByRole('button', { name: 'Save settings' }));
    expect(await form.findByText('At most 90 days.')).toBeInTheDocument();
  });
});
