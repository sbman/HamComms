import type {
  ArchiveList,
  AuditEntryView,
  OrganizationSettingsView,
  EventDetail,
} from '@hamcomms/shared';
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
const EVENT = '0198a000-0000-7000-8000-0000000000a1';
const OLD = '0198a000-0000-7000-8000-0000000000a2';

describe('archive (FR-15)', () => {
  const archived: ArchiveList = {
    records: [
      {
        id: OLD,
        type: 'events',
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

  it('FR-15.7 FR-15.8 archives several completed events at once, after confirming', async () => {
    const sent: unknown[] = [];
    const urls: string[] = [];
    fakeApi({
      ...signedInAs(admin),
      'GET /api/v1/admin/archive/events-to-archive': (_b, init) => {
        urls.push(String((init as { url?: string }).url ?? ''));
        return Response.json({
          events: [
            {
              id: EVENT,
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
    await screen.findByRole('table', { name: 'Events that can be archived' });
    await expectNoAxeViolations(container);
    await user.click(screen.getByRole('button', { name: 'Select all listed' }));
    await user.click(screen.getByRole('button', { name: 'Archive selected (2)' }));
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining('Desert Sky 50K, Canyon Rim 50'));
    expect(await screen.findByText('2 events archived.')).toBeInTheDocument();
    expect(sent).toEqual([{ type: 'events', ids: [EVENT, OLD], archived: true }]);
    void urls;
  });

  it('FR-15.4 searches archived records and unarchives one', async () => {
    const sent: unknown[] = [];
    const mock = fakeApi({
      ...signedInAs(admin),
      'GET /api/v1/admin/archive/events-to-archive': json({ events: [] }),
      'GET /api/v1/admin/archive': json(archived),
      'POST /api/v1/admin/archive': (body) => {
        sent.push(body);
        return Response.json({ changed: 1 });
      },
    });
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const user = userEvent.setup();
    renderApp('/admin/archive');
    const list = await screen.findByRole('list', { name: 'Archived events' });
    expect(within(list).getByRole('link', { name: 'Canyon Rim 50' })).toHaveAttribute(
      'href',
      `/events/${OLD}`,
    );
    await user.type(screen.getByLabelText('Search'), 'canyon');
    await user.click(screen.getByRole('button', { name: 'Search' }));
    expect(String(mock.mock.calls.at(-1)?.[0])).toContain(
      '/api/v1/admin/archive?type=events&q=canyon',
    );
    await user.click(screen.getByRole('button', { name: 'People' }));
    expect(String(mock.mock.calls.at(-1)?.[0])).toContain('type=users');
    await user.click(screen.getByRole('button', { name: 'Events' }));
    await user.click(await screen.findByRole('button', { name: 'Unarchive Canyon Rim 50' }));
    expect(await screen.findByText('Canyon Rim 50 unarchived.')).toBeInTheDocument();
    expect(sent).toEqual([{ type: 'events', ids: [OLD], archived: false }]);
  });

  it('FR-15.6 an archived event says it is read-only and offers Unarchive to Administrators', async () => {
    const event: EventDetail = {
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
      trackingMethod: null,
      archived: true,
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
      coordinators: [],
      organizers: [],
      permissions: {
        manage: false,
        administer: true,
        linkOrganizers: true,
        archive: false,
        transfer: false,
        suspend: false,
        viewStaffing: false,
        viewTeam: true,
      },
    };
    fakeApi({
      ...signedInAs(admin),
      [`GET /api/v1/events/${OLD}`]: json({ event }),
      'GET /api/v1/users': json({ users: [] }),
    });
    renderApp(`/events/${OLD}`);
    expect(await screen.findByText(/This event is read-only\./)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Edit details' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Unarchive event' })).toBeInTheDocument();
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
        entityType: 'event',
        entityId: EVENT,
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
    expect(within(table).getByRole('cell', { name: 'Changed event' })).toBeInTheDocument();
    expect(
      within(table).getByRole('cell', {
        name: 'venue: — → Ridgeline Trailhead; status: planned → open',
      }),
    ).toBeInTheDocument();
    await expectNoAxeViolations(container);
    await user.selectOptions(screen.getByLabelText('What'), 'event');
    await user.selectOptions(screen.getByLabelText('Action'), 'archive');
    expect(String(mock.mock.calls.at(-1)?.[0])).toContain('entityType=event&action=archive');
  });
});

describe('organization settings (NFR-3.5)', () => {
  const current: OrganizationSettingsView = {
    organizationName: 'HamComms',
    defaultTimeZone: 'UTC',
    tshirtSizes: ['S', 'M', 'L'],
    invitationExpiryDays: 7,
    sessionInactivityMinutes: 30,
    eventInvitationsPerWeek: 50,
    inviteMinAccountDays: 14,
    reportEditDays: 14,
    memberInvitationsPerWeek: 10,
    licenceCheckEnabled: true,
    voucherResponseDays: 7,
    requestRetryDays: 30,
    requestRetentionDays: 90,
    archiveAfterMonths: 12,
    removeAfterYears: 5,
    dormantAfterYears: 3,
    auditKeepYears: 3,
    retentionNoticeDays: 30,
    donationUrl: null,
    limitDatabaseGb: 15,
    limitStorageGb: 10,
    limitEmailsPerMonth: null,
    limitClassAOps: 1_000_000,
    limitClassBOps: 10_000_000,
    usageWarnPercent: 80,
    version: '2.0.0',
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
    // FR-18.10: the licence check and the request settings.
    await user.click(form.getByRole('switch', { name: /Approve U.S. licensees/ }));
    await user.clear(form.getByLabelText('Member invitations (per week)'));
    await user.type(form.getByLabelText('Member invitations (per week)'), '5');
    await user.click(form.getByRole('button', { name: 'Save settings' }));
    expect(await screen.findByText('Settings saved.')).toBeInTheDocument();
    expect(sent).toMatchObject({
      organizationName: 'County ARES',
      tshirtSizes: ['S', 'M', 'L', 'XL'],
      reportEditDays: 21,
      licenceCheckEnabled: false,
      memberInvitationsPerWeek: 5,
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
