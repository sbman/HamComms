import type {
  AssignmentCandidate,
  MyAssignment,
  EventDetail,
  EventTeam,
  RequestReview,
  StaffedStation,
  Staffing,
} from '@hamcomms/shared';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { expectNoAxeViolations } from '../../test/axe.ts';
import { fakeApi, json, signedInAs, testUser } from '../../test/fake-api.ts';
import { renderApp } from '../../test/render-app.tsx';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  localStorage.clear();
});

const EVENT_ID = '0198a000-0000-7000-8000-0000000000a1';
const NET = '0198a000-0000-7000-8000-0000000000b0';
const RIDGE = '0198a000-0000-7000-8000-0000000000b2';
const QUINN = '0198a000-0000-7000-8000-0000000000c2';
const AVERY = '0198a000-0000-7000-8000-0000000000c5';

const event = (manage: boolean): EventDetail => ({
  id: EVENT_ID,
  name: 'Ridgeline 100K',
  startDate: '2099-06-14',
  endDate: '2099-06-14',
  timeZone: 'America/Denver',
  venue: null,
  status: 'open',
  stationCount: 2,
  slotCount: 3,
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
  trackingMethod: 'Paper logs',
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
    viewStaffing: true,
    viewTeam: true,
  },
});

// Denver is UTC−6 in June: Net Control 04:30–20:00, Ridge Top 07:00–14:00 event time.
const station = (overrides: Partial<StaffedStation>): StaffedStation => ({
  id: NET,
  number: 0,
  name: 'Net Control',
  location: null,
  latitude: null,
  longitude: null,
  opensAt: '2099-06-14T10:30:00.000Z',
  closesAt: '2099-06-15T02:00:00.000Z',
  slots: 1,
  notes: null,
  isNetControl: true,
  isMobile: false,
  requiredGear: [],
  assignments: [
    {
      id: 'a1',
      userId: AVERY,
      helper: null,
      fullName: 'Avery Volunteer',
      callsign: 'N5OPD',
      phone: '555-0105',
      email: null,
      startsAt: '2099-06-14T10:30:00.000Z',
      endsAt: '2099-06-15T02:00:00.000Z',
      attendance: null,
    },
  ],
  gearCoverage: [],
  ...overrides,
});
const ridge = station({
  id: RIDGE,
  number: 2,
  name: 'Ridge Top',
  opensAt: '2099-06-14T13:00:00.000Z',
  closesAt: '2099-06-14T20:00:00.000Z',
  slots: 2,
  isNetControl: false,
  isMobile: false,
  assignments: [],
  gearCoverage: [
    { categoryId: 'g1', categoryName: 'Battery', icon: 'battery', required: 2, offered: 0 },
  ],
});

const review: RequestReview = {
  id: 'r1',
  userId: QUINN,
  fullName: 'Quinn Operator',
  callsign: 'N3OPB',
  phone: '555-0102',
  email: 'quinn@example.org',
  availability: 'available',
  status: 'pending',
  availableFrom: null,
  availableUntil: null,
  stations: [{ id: RIDGE, number: 2, name: 'Ridge Top' }],
  anyStation: true,
  gear: [
    { id: 'i1', description: '100 Ah battery', categoryId: 'g1', icon: 'battery', quantity: 1 },
  ],
  notes: 'Has a 4x4.',
  updatedAt: '2099-01-01T00:00:00.000Z',
  assignedStationIds: [],
};

const candidates: AssignmentCandidate[] = [
  {
    userId: QUINN,
    fullName: 'Quinn Operator',
    callsign: 'N3OPB',
    phone: null,
    email: null,
    request: { id: 'r1', status: 'pending', availability: 'available', rank: 1, anyStation: true },
    warnings: [],
    suggested: { startsAt: '2099-06-14T13:00:00.000Z', endsAt: '2099-06-14T20:00:00.000Z' },
    gearMatches: ['Battery'],
    assignedHere: false,
  },
  {
    userId: AVERY,
    fullName: 'Avery Volunteer',
    callsign: 'N5OPD',
    phone: null,
    email: null,
    request: {
      id: 'r5',
      status: 'assigned',
      availability: 'available',
      rank: null,
      anyStation: false,
    },
    warnings: [{ kind: 'overlap', message: 'Already at 00 Net Control.' }],
    suggested: { startsAt: '2099-06-14T13:00:00.000Z', endsAt: '2099-06-14T20:00:00.000Z' },
    gearMatches: [],
    assignedHere: false,
  },
];

function handlers(manage: boolean, extra: Parameters<typeof fakeApi>[0] = {}) {
  const staffing: Staffing = {
    canManage: manage,
    stations: [station({}), ridge],
    requests: manage ? [review] : null,
  };
  return {
    ...signedInAs(testUser({ coordinatorEventIds: manage ? [EVENT_ID] : [] })),
    [`GET /api/v1/events/${EVENT_ID}`]: json({ event: event(manage) }),
    [`GET /api/v1/events/${EVENT_ID}/staffing`]: json(staffing),
    [`GET /api/v1/events/${EVENT_ID}/stations/${RIDGE}/candidates`]: json({ candidates }),
    ...extra,
  };
}

describe('coverage screen (FR-11.1–11.3, Style Guide §7.1)', () => {
  it('shows totals, the scope, the waterfall and the stations open at the cursor', async () => {
    fakeApi(handlers(true));
    const { container } = renderApp(`/events/${EVENT_ID}/coverage`);

    expect(
      await screen.findByText(/1 of 2 stations fully staffed · \d+% of hours covered/),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('img', { name: /Scope: operators on duty against needed/ }),
    ).toBeInTheDocument();
    const waterfall = screen.getByRole('list', { name: 'Waterfall: station open windows' });
    expect(
      within(waterfall).getByRole('button', {
        name: /02 Ridge Top, 07:00–14:00 · UNSTAFFED/,
      }),
    ).toBeInTheDocument();
    // The cursor starts at the first opening: 04:30, when only Net Control is open.
    const knob = screen.getByRole('slider', { name: 'Time cursor' });
    expect(knob).toHaveAttribute('aria-valuetext', '04:30, 1 of 1 on duty, 1 stations open');
    await expectNoAxeViolations(container);
  });

  it('the VFO knob moves the cursor, and the open stations follow', async () => {
    fakeApi(handlers(true));
    const user = userEvent.setup();
    renderApp(`/events/${EVENT_ID}/coverage`);
    const knob = await screen.findByRole('slider', { name: 'Time cursor' });
    knob.focus();
    // Page Up moves 5 × 15 minutes; three presses: 04:30 → 08:15.
    await user.keyboard('{PageUp}{PageUp}{PageUp}');
    expect(knob).toHaveAttribute('aria-valuetext', '08:15, 1 of 3 on duty, 2 stations open');
    const open = screen.getByRole('list', { name: 'Stations open at the cursor' });
    expect(within(open).getAllByRole('button')).toHaveLength(2);
  });

  it('clicking an hour on the scope moves the cursor there, and a station’s name opens it', async () => {
    fakeApi(handlers(true));
    const user = userEvent.setup();
    const { container } = renderApp(`/events/${EVENT_ID}/coverage`);
    const knob = await screen.findByRole('slider', { name: 'Time cursor' });
    const hour = [...container.querySelectorAll('rect[data-hour]')].find(
      (r) => r.querySelector('title')?.textContent === '08:00',
    );
    await user.click(hour!);
    expect(knob).toHaveAttribute('aria-valuetext', '08:00, 1 of 3 on duty, 2 stations open');

    const waterfall = screen.getByRole('list', { name: 'Waterfall: station open windows' });
    await user.click(within(waterfall).getByText('Ridge Top'));
    expect(screen.getByRole('region', { name: '02 Ridge Top' })).toBeInTheDocument();
  });

  it('FR-11.14 a manager assigns themselves with one key, without searching', async () => {
    const sent: unknown[] = [];
    const me: AssignmentCandidate = {
      ...candidates[0]!,
      userId: 'user-1',
      fullName: 'Parker Operator',
      callsign: 'N2OPA',
      request: null,
      gearMatches: [],
    };
    fakeApi(
      handlers(true, {
        [`GET /api/v1/events/${EVENT_ID}/stations/${RIDGE}/candidates`]: json({
          candidates: [...candidates, me],
          helpers: [],
        }),
        [`POST /api/v1/events/${EVENT_ID}/assignments`]: (body) => {
          sent.push(body);
          return Response.json({ id: 'a3' }, { status: 201 });
        },
      }),
    );
    const user = userEvent.setup();
    const { container } = renderApp(`/events/${EVENT_ID}/coverage`);
    await user.click(await screen.findByRole('button', { name: /02 Ridge Top, 07:00/ }));
    const panel = screen.getByRole('region', { name: '02 Ridge Top' });
    // Not in the default list (no request), but offered as Assign myself.
    const list = await within(panel).findByRole('list', {
      name: 'Operators who could be assigned',
    });
    expect(within(list).queryByText('Parker Operator')).not.toBeInTheDocument();
    await expectNoAxeViolations(container);
    await user.click(within(panel).getByRole('button', { name: 'Assign myself' }));
    expect(await within(panel).findByText('You’re assigned, 07:00–14:00.')).toBeInTheDocument();
    expect(sent).toEqual([expect.objectContaining({ stationId: RIDGE, userId: 'user-1' })]);
  });

  it('FR-11.14 Assign myself is unavailable, saying where, when already assigned at the same time', async () => {
    const me: AssignmentCandidate = {
      ...candidates[0]!,
      userId: 'user-1',
      fullName: 'Parker Operator',
      request: null,
      warnings: [{ kind: 'overlap', message: 'Already at 00 Net Control, 04:30–14:00.' }],
    };
    fakeApi(
      handlers(true, {
        [`GET /api/v1/events/${EVENT_ID}/stations/${RIDGE}/candidates`]: json({
          candidates: [me],
          helpers: [],
        }),
      }),
    );
    const user = userEvent.setup();
    renderApp(`/events/${EVENT_ID}/coverage`);
    await user.click(await screen.findByRole('button', { name: /02 Ridge Top, 07:00/ }));
    const panel = screen.getByRole('region', { name: '02 Ridge Top' });
    expect(await within(panel).findByRole('button', { name: 'Assign myself' })).toBeDisabled();
    expect(
      within(panel).getByText(
        /already assigned elsewhere at the same time\. Already at 00 Net Control, 04:30–14:00\./,
      ),
    ).toBeInTheDocument();
  });

  it('FR-11.2 FR-6.4 FR-6.5 opens a station, shows gear shortfalls and assigns a requester', async () => {
    const sent: unknown[] = [];
    fakeApi(
      handlers(true, {
        [`POST /api/v1/events/${EVENT_ID}/assignments`]: (body) => {
          sent.push(body);
          return Response.json({ id: 'a2' }, { status: 201 });
        },
      }),
    );
    const user = userEvent.setup();
    const { container } = renderApp(`/events/${EVENT_ID}/coverage`);
    await user.click(await screen.findByRole('button', { name: /02 Ridge Top, 07:00/ }));

    const panel = screen.getByRole('region', { name: '02 Ridge Top' });
    expect(within(panel).getByText('Short 2')).toBeInTheDocument();
    const list = await within(panel).findByRole('list', {
      name: 'Operators who could be assigned',
    });
    expect(within(list).getByText('1st choice')).toBeInTheDocument();
    expect(within(list).getByText('Offers: Battery')).toBeInTheDocument();
    expect(within(list).getByText('Already at 00 Net Control.')).toBeInTheDocument();
    await expectNoAxeViolations(container);

    await user.click(within(list).getByRole('button', { name: 'Assign Quinn Operator' }));
    expect(
      await within(panel).findByText('Quinn Operator assigned, 07:00–14:00.'),
    ).toBeInTheDocument();
    expect(sent).toEqual([
      {
        stationId: RIDGE,
        userId: QUINN,
        startsAt: '2099-06-14T07:00',
        endsAt: '2099-06-14T14:00',
        confirmWarnings: false,
      },
    ]);
  });

  it('FR-11.10 FR-11.11 assigns a helper who isn’t on HamComms, marked as such', async () => {
    const sent: unknown[] = [];
    fakeApi(
      handlers(true, {
        [`GET /api/v1/events/${EVENT_ID}/stations/${RIDGE}/candidates`]: json({
          candidates: [],
          helpers: [
            {
              helperId: 'h1',
              fullName: 'Jordan Helper',
              callsign: 'N0HELP',
              groupName: 'Ridgeline Amateur Radio Club',
              warnings: [],
              gearMatches: ['Battery'],
              assignedHere: false,
            },
          ],
        }),
        [`POST /api/v1/events/${EVENT_ID}/assignments`]: (body) => {
          sent.push(body);
          return Response.json({ id: 'a3' }, { status: 201 });
        },
      }),
    );
    const user = userEvent.setup();
    const { container } = renderApp(`/events/${EVENT_ID}/coverage`);
    await user.click(await screen.findByRole('button', { name: /02 Ridge Top, 07:00/ }));
    const panel = screen.getByRole('region', { name: '02 Ridge Top' });
    const list = await within(panel).findByRole('list', { name: 'Helpers who could be assigned' });
    expect(list).toHaveTextContent('Not on HamComms');
    expect(list).toHaveTextContent('Brings: Battery');
    await expectNoAxeViolations(container);
    await user.click(within(list).getByRole('button', { name: 'Assign Jordan Helper' }));
    await waitFor(() =>
      expect(sent).toEqual([
        {
          stationId: RIDGE,
          helperId: 'h1',
          startsAt: '2099-06-14T07:00',
          endsAt: '2099-06-14T14:00',
          confirmWarnings: false,
        },
      ]),
    );
  });

  it('FR-11.3 shows the hours still needed and fills them with someone’s limited hours', async () => {
    // Ridge Top (07:00–14:00, 1 slot): Avery covers 07:00–10:00; Quinn can work 10:00–12:00.
    const partly = {
      ...ridge,
      slots: 1,
      assignments: [
        {
          id: 'a9',
          userId: AVERY,
          helper: null,
          fullName: 'Avery Volunteer',
          callsign: 'N5OPD',
          phone: null,
          email: null,
          startsAt: '2099-06-14T13:00:00.000Z',
          endsAt: '2099-06-14T16:00:00.000Z',
          attendance: null,
        },
      ],
    };
    const sent: unknown[] = [];
    fakeApi({
      ...handlers(true),
      [`GET /api/v1/events/${EVENT_ID}/staffing`]: json({
        canManage: true,
        stations: [station({}), partly],
        requests: [],
      }),
      [`GET /api/v1/events/${EVENT_ID}/stations/${RIDGE}/candidates`]: () => {
        return Response.json({
          candidates: [
            {
              ...candidates[0],
              suggested: {
                startsAt: '2099-06-14T16:00:00.000Z',
                endsAt: '2099-06-14T18:00:00.000Z',
              },
            },
          ],
        });
      },
      [`POST /api/v1/events/${EVENT_ID}/assignments`]: (body) => {
        sent.push(body);
        return Response.json({ id: 'a10' }, { status: 201 });
      },
    });
    const user = userEvent.setup();
    renderApp(`/events/${EVENT_ID}/coverage`);
    expect(
      await screen.findByRole('button', {
        name: /02 Ridge Top, 07:00–14:00 · 1 op · NEED 10:00–14:00/,
      }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /02 Ridge Top, 07:00/ }));

    const panel = screen.getByRole('region', { name: '02 Ridge Top' });
    const gaps = within(panel).getByRole('list', { name: 'Times Ridge Top still needs operators' });
    expect(within(gaps).getByRole('button', { name: '10:00–14:00' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(within(panel).getByLabelText('From')).toHaveValue('2099-06-14T10:00');
    const list = await within(panel).findByRole('list', {
      name: 'Operators who could be assigned',
    });
    expect(within(list).getByText('Hours: 10:00–12:00 (their availability)')).toBeInTheDocument();
    await user.click(within(list).getByRole('button', { name: 'Assign Quinn Operator' }));
    expect(
      await within(panel).findByText('Quinn Operator assigned, 10:00–12:00.'),
    ).toBeInTheDocument();
    expect(sent).toEqual([
      expect.objectContaining({ startsAt: '2099-06-14T10:00', endsAt: '2099-06-14T12:00' }),
    ]);
  });

  it('FR-11.4 asks before assigning despite a warning', async () => {
    const sent: { confirmWarnings: boolean }[] = [];
    fakeApi(
      handlers(true, {
        [`POST /api/v1/events/${EVENT_ID}/assignments`]: (body) => {
          const b = body as { confirmWarnings: boolean };
          sent.push(b);
          return b.confirmWarnings
            ? Response.json({ id: 'a3' }, { status: 201 })
            : Response.json(
                {
                  error: {
                    code: 'ASSIGNMENT_WARNINGS',
                    message: 'Check before assigning: Already at 00 Net Control.',
                  },
                },
                { status: 409 },
              );
        },
      }),
    );
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    const user = userEvent.setup();
    renderApp(`/events/${EVENT_ID}/coverage`);
    await user.click(await screen.findByRole('button', { name: /02 Ridge Top, 07:00/ }));
    await user.click(await screen.findByRole('button', { name: 'Assign Avery Volunteer' }));
    expect(await screen.findByText('Avery Volunteer assigned, 07:00–14:00.')).toBeInTheDocument();
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining('Already at 00 Net Control.'));
    expect(sent.map((s) => s.confirmWarnings)).toEqual([false, true]);
  });

  it('FR-11.15 overstaffs a full station after the manager confirms', async () => {
    const sent: { confirmWarnings: boolean }[] = [];
    fakeApi(
      handlers(true, {
        [`GET /api/v1/events/${EVENT_ID}/stations/${NET}/candidates`]: json({
          candidates: [candidates[0]],
          helpers: [],
        }),
        [`POST /api/v1/events/${EVENT_ID}/assignments`]: (body) => {
          const b = body as { confirmWarnings: boolean };
          sent.push(b);
          return b.confirmWarnings
            ? Response.json({ id: 'a3' }, { status: 201 })
            : Response.json(
                {
                  error: {
                    code: 'ASSIGNMENT_WARNINGS',
                    message:
                      'Check before assigning: Net Control is full Sat 14 Jun 07:00–14:00 (1 of 1 on duty); this overstaffs it.',
                  },
                },
                { status: 409 },
              );
        },
      }),
    );
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    const user = userEvent.setup();
    const { container } = renderApp(`/events/${EVENT_ID}/coverage`);
    await user.click(await screen.findByRole('button', { name: /00 Net Control, 04:30/ }));
    const panel = screen.getByRole('region', { name: '00 Net Control' });
    // Full, and still offered for assigning (FR-11.15 shows it as fully staffed).
    expect(within(panel).getByText('Fully staffed for all its hours.')).toBeInTheDocument();
    expect(
      within(panel).getByText(/Net Control is fully staffed\. Anyone you assign now overstaffs it/),
    ).toBeInTheDocument();
    await expectNoAxeViolations(container);
    await user.click(await within(panel).findByRole('button', { name: 'Assign Quinn Operator' }));
    expect(await within(panel).findByText(/Quinn Operator assigned/)).toBeInTheDocument();
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining('this overstaffs it'));
    expect(sent.map((x) => x.confirmWarnings)).toEqual([false, true]);
  });

  it('offers the same data as a table', async () => {
    fakeApi(handlers(true));
    const user = userEvent.setup();
    renderApp(`/events/${EVENT_ID}/coverage`);
    await user.click(await screen.findByRole('button', { name: 'Show as table' }));
    const table = screen.getByRole('table', { name: 'Stations, hours and staffing' });
    expect(within(table).getByRole('rowheader', { name: '02 Ridge Top' })).toBeInTheDocument();
    expect(within(table).getByText('Short: Battery')).toBeInTheDocument();
  });

  it('Event Organizers see staffing but can’t change it', async () => {
    fakeApi(handlers(false));
    const user = userEvent.setup();
    renderApp(`/events/${EVENT_ID}/coverage`);
    await user.click(await screen.findByRole('button', { name: /00 Net Control, 04:30/ }));
    const panel = screen.getByRole('region', { name: '00 Net Control' });
    expect(within(panel).getByText('Avery Volunteer')).toBeInTheDocument();
    expect(within(panel).queryByRole('button', { name: /Remove/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Requests/ })).not.toBeInTheDocument();
  });
});

describe('request review (FR-11.1, FR-11.7)', () => {
  it('lists requests with stations, gear and notes, and assigns a requested station', async () => {
    const sent: unknown[] = [];
    fakeApi(
      handlers(true, {
        [`POST /api/v1/events/${EVENT_ID}/assignments`]: (body) => {
          sent.push(body);
          return Response.json({ id: 'a2' }, { status: 201 });
        },
        [`PUT /api/v1/events/${EVENT_ID}/requests/r1/decision`]: (body) => {
          sent.push(body);
          return Response.json({ ok: true });
        },
      }),
    );
    const user = userEvent.setup();
    const { container } = renderApp(`/events/${EVENT_ID}/requests`);
    const pending = await screen.findByRole('region', { name: 'Pending (1)' });
    expect(within(pending).getByText('1. 02 Ridge Top, then any station')).toBeInTheDocument();
    expect(within(pending).getByText('100 Ah battery')).toBeInTheDocument();
    expect(within(pending).getByText('Has a 4x4.')).toBeInTheDocument();
    await expectNoAxeViolations(container);

    await user.click(
      within(pending).getByRole('button', { name: 'Assign to 02 Ridge Top (Quinn Operator)' }),
    );
    expect(await screen.findByText('Quinn Operator assigned to Ridge Top.')).toBeInTheDocument();
    await user.click(within(pending).getByRole('button', { name: 'Not needed (Quinn Operator)' }));
    expect(await screen.findByText('Quinn Operator marked not assigned.')).toBeInTheDocument();
    expect(sent).toEqual([
      { stationId: RIDGE, userId: QUINN, confirmWarnings: false },
      { status: 'not_assigned' },
    ]);
  });

  it('emails everyone assigned', async () => {
    let sent: unknown;
    fakeApi(
      handlers(true, {
        [`POST /api/v1/events/${EVENT_ID}/messages`]: (body) => {
          sent = body;
          return Response.json({ sent: 4 });
        },
      }),
    );
    const user = userEvent.setup();
    renderApp(`/events/${EVENT_ID}/requests`);
    await user.click(await screen.findByRole('button', { name: 'Email operators' }));
    const form = within(screen.getByRole('form', { name: 'Email operators' }));
    await user.type(form.getByLabelText('Subject'), 'Radio check');
    await user.type(form.getByLabelText('Message'), 'Net opens at 05:00.');
    await user.click(form.getByRole('button', { name: 'Send' }));
    expect(await screen.findByText('Message sent to 4 people.')).toBeInTheDocument();
    expect(sent).toEqual({
      audience: 'assigned',
      subject: 'Radio check',
      body: 'Net opens at 05:00.',
    });
  });
});

describe('the event team and my assignment (FR-10.3, FR-11.5)', () => {
  it('shows the team with the contact details the API allows', async () => {
    const team: EventTeam = {
      stations: [
        {
          id: NET,
          number: 0,
          name: 'Net Control',
          opensAt: '2099-06-14T10:30:00.000Z',
          closesAt: '2099-06-15T02:00:00.000Z',
          slots: 2,
          members: [
            {
              userId: AVERY,
              helper: null,
              fullName: 'Avery Volunteer',
              callsign: 'N5OPD',
              phone: '555-0105',
              email: null,
              startsAt: '2099-06-14T10:30:00.000Z',
              endsAt: '2099-06-15T02:00:00.000Z',
              assignmentId: 'm-AVERY',
              attendance: null,
            },
            {
              userId: QUINN,
              helper: null,
              fullName: 'Quinn Operator',
              callsign: 'N3OPB',
              phone: null,
              email: null,
              startsAt: '2099-06-14T10:30:00.000Z',
              endsAt: '2099-06-14T16:00:00.000Z',
              assignmentId: 'm-QUINN',
              attendance: null,
            },
          ],
        },
      ],
    };
    fakeApi(handlers(false, { [`GET /api/v1/events/${EVENT_ID}/team`]: json(team) }));
    const { container } = renderApp(`/events/${EVENT_ID}/team`);
    const members = within(await screen.findByRole('list', { name: 'Team at Net Control' }));
    expect(members.getByRole('link', { name: '555-0105' })).toHaveAttribute('href', 'tel:555-0105');
    expect(members.getAllByRole('link')).toHaveLength(1);
    await expectNoAxeViolations(container);
  });

  it('shows the next assignment on Mine, with keys and a bring list kept on this device', async () => {
    const assignment: MyAssignment = {
      id: 'a1',
      event: {
        id: EVENT_ID,
        name: 'Ridgeline 100K',
        startDate: '2099-06-14',
        endDate: '2099-06-14',
        timeZone: 'America/Denver',
        status: 'staffed',
      },
      station: {
        ...ridge,
        location: 'Mile 18',
        latitude: 39.55,
        longitude: -105.78,
        requiredGear: [
          { categoryId: 'g1', categoryName: 'Battery', icon: 'battery', quantity: 2, notes: null },
        ],
      },
      startsAt: '2099-06-14T15:00:00.000Z',
      endsAt: '2099-06-14T20:00:00.000Z',
      filled: 1,
    };
    fakeApi({
      ...signedInAs(testUser()),
      'GET /api/v1/assignments/mine': json({ assignments: [assignment] }),
      'GET /api/v1/requests/mine': json({ requests: [] }),
    });
    const user = userEvent.setup();
    const { container } = renderApp('/home');

    const panel = await screen.findByRole('region', { name: 'Assignment: Ridgeline 100K' });
    expect(within(panel).getByRole('heading', { name: '02 · Ridge Top' })).toBeInTheDocument();
    expect(within(panel).getByText(/09:00–14:00/)).toBeInTheDocument();
    expect(within(panel).getByText(/Station open/)).toBeInTheDocument();
    const keys = within(screen.getByRole('navigation', { name: 'Assignment actions' }));
    expect(keys.getByRole('link', { name: /Directions/ })).toHaveAttribute(
      'href',
      expect.stringContaining('openstreetmap'),
    );
    expect(keys.getByRole('link', { name: /My team/ })).toHaveAttribute(
      'href',
      `/events/${EVENT_ID}/team`,
    );
    expect(keys.getByRole('button', { name: /Submit AAR/ })).toBeDisabled();
    await expectNoAxeViolations(container);

    await user.click(screen.getByRole('checkbox', { name: /Battery ×2/ }));
    expect(JSON.parse(localStorage.getItem('hamcomms.bring.a1')!)).toEqual(['g1']);
  });
});
