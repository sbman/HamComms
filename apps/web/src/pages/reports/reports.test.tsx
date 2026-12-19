import type {
  HistoryEntry,
  EventDetail,
  EventTeam,
  ReportDetail,
  ReportList,
  ReportOptions,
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

const EVENT_ID = '0198a000-0000-7000-8000-0000000000a1';
const MESA = '0198a000-0000-7000-8000-0000000000b2';
const event = (manage = false): EventDetail => ({
  id: EVENT_ID,
  name: 'Desert Sky 50K',
  startDate: '2026-10-17',
  endDate: '2026-10-17',
  timeZone: 'America/Denver',
  venue: null,
  status: 'completed',
  stationCount: 2,
  slotCount: 2,
  myRoles: manage ? ['coordinator'] : [],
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
  archived: false,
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
    manage,
    administer: false,
    linkOrganizers: manage,
    archive: false,
    transfer: false,
    suspend: false,
    viewStaffing: manage,
    viewTeam: true,
  },
});
const summary = {
  id: 'r1',
  event: {
    id: EVENT_ID,
    name: 'Desert Sky 50K',
    startDate: '2026-10-17',
    timeZone: 'America/Denver',
  },
  station: { id: MESA, label: '02 Mesa Top' },
  author: { id: 'u2', fullName: 'Quinn Operator', callsign: 'N3OPB' },
  submittedAt: '2026-10-18T00:00:00.000Z',
  updatedAt: '2026-10-18T00:00:00.000Z',
  excerpt: 'Clear simplex path to net control.',
  attachmentCount: 1,
};
const list: ReportList = { reports: [summary], total: 1, page: 1, pageSize: 20 };
const filters = {
  events: [{ id: EVENT_ID, name: 'Desert Sky 50K', startDate: '2026-10-17' }],
  stations: [{ id: MESA, label: '02 Mesa Top' }],
  authors: [{ id: 'u2', fullName: 'Quinn Operator', callsign: 'N3OPB' }],
};
const detail = (canEdit: boolean): ReportDetail => ({
  ...summary,
  wentWell: 'Clear simplex path to net control.',
  issues: 'Battery ran low.',
  recommendations: null,
  files: [{ id: 'f1', name: 'log.txt', contentType: 'text/plain', sizeBytes: 120 }],
  canEdit,
  editableUntil: '2026-11-01T00:00:00.000Z',
});

describe('after-action reports (FR-13)', () => {
  it('FR-13.6 browses with filters kept in the address, and searches the text', async () => {
    const urls: string[] = [];
    const mock = fakeApi({
      ...signedInAs(testUser()),
      'GET /api/v1/reports': () => Response.json(list),
      'GET /api/v1/reports/filters': json(filters),
    });
    const user = userEvent.setup();
    const { container, router } = renderApp('/reports');
    const results = await screen.findByRole('list', { name: 'Reports' });
    expect(
      within(results).getByRole('link', { name: 'Desert Sky 50K: 02 Mesa Top' }),
    ).toHaveAttribute('href', '/reports/r1');
    expect(within(results).getByText(/Quinn Operator N3OPB · 1 attachment/)).toBeInTheDocument();
    await expectNoAxeViolations(container);

    await user.selectOptions(screen.getByLabelText('Event'), EVENT_ID);
    await user.selectOptions(screen.getByLabelText('Station'), MESA);
    await user.type(screen.getByLabelText('Search the text'), 'battery');
    await user.click(screen.getByRole('button', { name: 'Search' }));
    expect(router.state.location.search).toBe(`?eventId=${EVENT_ID}&stationId=${MESA}&q=battery`);
    for (const [input] of mock.mock.calls) urls.push(String(input));
    expect(urls.at(-1)).toContain(
      `/api/v1/reports?eventId=${EVENT_ID}&stationId=${MESA}&q=battery&page=1`,
    );
  });

  it('FR-13.5 reads a report with its sections and attachments', async () => {
    fakeApi({ ...signedInAs(testUser()), 'GET /api/v1/reports/r1': json(detail(false)) });
    const { container } = renderApp('/reports/r1');
    expect(
      await screen.findByRole('heading', { level: 1, name: '02 Mesa Top' }),
    ).toBeInTheDocument();
    expect(
      within(screen.getByRole('region', { name: 'Issues encountered' })).getByText(
        'Battery ran low.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'log.txt' })).toHaveAttribute(
      'href',
      '/api/v1/reports/r1/files/f1',
    );
    expect(screen.queryByRole('link', { name: 'Edit report' })).not.toBeInTheDocument();
    await expectNoAxeViolations(container);
  });

  it('FR-13.2 FR-13.4 the author attaches a file while they can still edit', async () => {
    const uploads: FormData[] = [];
    fakeApi({
      ...signedInAs(testUser()),
      'GET /api/v1/reports/r1': json(detail(true)),
      'POST /api/v1/reports/r1/files': (_body, init) => {
        uploads.push(init.body as FormData);
        return Response.json(
          { id: 'f2', name: 'photo.png', contentType: 'image/png', sizeBytes: 9 },
          { status: 201 },
        );
      },
    });
    const user = userEvent.setup();
    renderApp('/reports/r1');
    expect(await screen.findByRole('link', { name: 'Edit report' })).toHaveAttribute(
      'href',
      '/reports/r1/edit',
    );
    await user.upload(
      screen.getByLabelText('Attach a photo, log or document'),
      new File(['png'], 'photo.png', { type: 'image/png' }),
    );
    expect(await screen.findByText('photo.png attached.')).toBeInTheDocument();
    expect((uploads[0]!.get('file') as File).name).toBe('photo.png');
  });

  it('FR-13.1 writes a report for a station worked, from the event’s Reports section', async () => {
    let sent: unknown;
    const options: ReportOptions = {
      reason: null,
      stations: [{ id: MESA, number: 2, name: 'Mesa Top', reportId: null }],
      eventLevel: { allowed: false, reportId: null },
    };
    fakeApi({
      ...signedInAs(testUser()),
      [`GET /api/v1/events/${EVENT_ID}`]: json({ event: event() }),
      [`GET /api/v1/events/${EVENT_ID}/report-options`]: json(options),
      'GET /api/v1/reports': json({ reports: [], total: 0, page: 1, pageSize: 20 }),
      [`POST /api/v1/events/${EVENT_ID}/reports`]: (body) => {
        sent = body;
        return Response.json({ id: 'r9' }, { status: 201 });
      },
      'GET /api/v1/reports/r9': json({ ...detail(true), id: 'r9' }),
    });
    const user = userEvent.setup();
    const { container, router } = renderApp(`/events/${EVENT_ID}/reports`);
    await user.click(await screen.findByRole('link', { name: 'Write a report: 02 Mesa Top' }));
    const form = await screen.findByRole('form', { name: 'After-action report' });
    await expectNoAxeViolations(container);
    await user.click(within(form).getByRole('button', { name: 'Submit report' }));
    expect(
      await within(form).findByText('Write something in at least one section.'),
    ).toBeInTheDocument();
    await user.type(within(form).getByLabelText('What went well'), 'Good coverage.');
    await user.click(within(form).getByRole('button', { name: 'Submit report' }));
    expect(await screen.findByText('Report submitted.')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/reports/r9');
    expect(sent).toEqual({
      stationId: MESA,
      wentWell: 'Good coverage.',
      issues: null,
      recommendations: null,
    });
  });

  it('FR-13.3 explains when reports can’t be written yet', async () => {
    fakeApi({
      ...signedInAs(testUser()),
      [`GET /api/v1/events/${EVENT_ID}`]: json({ event: event() }),
      [`GET /api/v1/events/${EVENT_ID}/report-options`]: json({
        reason: 'Reports can be written from event day, 2027-06-14.',
        stations: [{ id: MESA, number: 2, name: 'Mesa Top', reportId: null }],
        eventLevel: { allowed: false, reportId: null },
      }),
      'GET /api/v1/reports': json({ reports: [], total: 0, page: 1, pageSize: 20 }),
    });
    renderApp(`/events/${EVENT_ID}/reports`);
    expect(
      await screen.findByText('Reports can be written from event day, 2027-06-14.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Write a report/ })).not.toBeInTheDocument();
  });

  it('FR-13.9 Event Organizers aren’t offered reports', async () => {
    fakeApi({
      ...signedInAs(testUser({ kind: 'organizer', organizerEventIds: [EVENT_ID] })),
      [`GET /api/v1/events/${EVENT_ID}`]: json({ event: event() }),
    });
    renderApp(`/events/${EVENT_ID}`);
    await screen.findByRole('link', { name: /Overview/ });
    expect(screen.queryByRole('link', { name: /Reports/ })).not.toBeInTheDocument();
  });
});

describe('participation history (FR-14)', () => {
  const entries: HistoryEntry[] = [
    {
      id: 'a1',
      source: 'assignment',
      eventId: EVENT_ID,
      eventName: 'Desert Sky 50K',
      eventDate: '2026-10-17',
      stationName: '02 Mesa Top',
      startsAt: '2026-10-17T14:00:00.000Z',
      endsAt: '2026-10-17T22:00:00.000Z',
      timeZone: 'America/Denver',
      attendance: 'worked',
      notes: null,
      eventTypeName: null,
      region: null,
    },
    {
      id: 'h1',
      source: 'manual',
      eventId: null,
      eventName: 'Old Mill Marathon',
      eventDate: '2019-05-04',
      stationName: 'Aid 3',
      startsAt: null,
      endsAt: null,
      timeZone: null,
      attendance: null,
      notes: 'From the 2019 paper roster.',
      eventTypeName: null,
      region: null,
    },
  ];

  it('FR-14.2 shows my events and stations worked', async () => {
    fakeApi({ ...signedInAs(testUser()), 'GET /api/v1/history/mine': json({ entries }) });
    const { container } = renderApp('/home/history');
    const list = within(await screen.findByRole('list', { name: 'Events worked' }));
    expect(list.getByRole('link', { name: 'Desert Sky 50K' })).toHaveAttribute(
      'href',
      `/events/${EVENT_ID}`,
    );
    expect(list.getByText('Worked')).toBeInTheDocument();
    expect(list.getByText('Old Mill Marathon')).toBeInTheDocument();
    expect(list.getByText('Added by an Administrator')).toBeInTheDocument();
    await expectNoAxeViolations(container);
  });

  it('FR-14.4 event managers mark attendance on the team page', async () => {
    const sent: unknown[] = [];
    const team: EventTeam = {
      stations: [
        {
          id: MESA,
          number: 2,
          name: 'Mesa Top',
          opensAt: '2026-10-17T14:00:00.000Z',
          closesAt: '2026-10-17T22:00:00.000Z',
          slots: 1,
          members: [
            {
              userId: 'u2',
              helper: null,
              fullName: 'Quinn Operator',
              callsign: 'N3OPB',
              phone: null,
              email: null,
              startsAt: '2026-10-17T14:00:00.000Z',
              endsAt: '2026-10-17T22:00:00.000Z',
              assignmentId: 'as1',
              attendance: null,
            },
          ],
        },
      ],
    };
    fakeApi({
      ...signedInAs(testUser({ coordinatorEventIds: [EVENT_ID] })),
      [`GET /api/v1/events/${EVENT_ID}`]: json({ event: event(true) }),
      [`GET /api/v1/events/${EVENT_ID}/team`]: json(team),
      [`PUT /api/v1/events/${EVENT_ID}/assignments/as1/attendance`]: (body) => {
        sent.push(body);
        return Response.json({ ok: true });
      },
      [`POST /api/v1/events/${EVENT_ID}/attendance/all-worked`]: () => {
        sent.push('all');
        return Response.json({ marked: 1 });
      },
    });
    const user = userEvent.setup();
    const { container } = renderApp(`/events/${EVENT_ID}/team`);
    const group = within(
      await screen.findByRole('group', { name: 'Attendance for Quinn Operator' }),
    );
    await expectNoAxeViolations(container);
    await user.click(group.getByRole('button', { name: 'No-show' }));
    await user.click(screen.getByRole('button', { name: 'Mark everyone worked' }));
    expect(await screen.findByText('1 marked as worked.')).toBeInTheDocument();
    expect(sent).toEqual([{ attendance: 'no_show' }, 'all']);
  });

  it('FR-14.3 FR-14.4 Administrators see an operator’s history and add a past event', async () => {
    let sent: unknown;
    fakeApi({
      ...signedInAs(testUser({ isAdmin: true })),
      'GET /api/v1/settings': json({
        organizationName: 'County ARES',
        tshirtSizes: ['M'],
        defaultTimeZone: 'UTC',
      }),
      'GET /api/v1/operators/u2': json({
        profile: {
          id: 'u2',
          email: 'quinn@example.org',
          fullName: 'Quinn Operator',
          callsign: 'N3OPB',
          kind: 'operator',
          isAdmin: false,
          mobilePhone: null,
          contactSharing: false,
          secondaryPhone: null,
          mailingAddress: null,
          tshirtSize: null,
          licenseClass: null,
          emergencyContactName: null,
          emergencyContactPhone: null,
          themePreference: 'system',
          previousCallsigns: [],
          homeLocation: null,
          distanceUnit: null,
          operatorSearchOptIn: false,
        },
        gear: [],
      }),
      'GET /api/v1/operators/u2/history': json({ entries: [entries[0]] }),
      'POST /api/v1/operators/u2/history': (body) => {
        sent = body;
        return Response.json({ id: 'h2' }, { status: 201 });
      },
    });
    const user = userEvent.setup();
    renderApp('/admin/operators/u2');
    const section = within(await screen.findByRole('region', { name: 'History' }));
    expect(await section.findByRole('link', { name: 'Desert Sky 50K' })).toBeInTheDocument();
    await user.click(section.getByRole('button', { name: 'Add a past event' }));
    const form = within(screen.getByRole('form', { name: 'Add a past event' }));
    await user.type(form.getByLabelText('Event name'), 'Old Mill Marathon');
    await user.type(form.getByLabelText('Event date'), '2019-05-04');
    await user.click(form.getByRole('button', { name: 'Add to history' }));
    expect(await screen.findByText('Old Mill Marathon added.')).toBeInTheDocument();
    expect(sent).toEqual({
      eventName: 'Old Mill Marathon',
      eventDate: '2019-05-04',
      stationName: null,
      notes: null,
    });
  });
});
