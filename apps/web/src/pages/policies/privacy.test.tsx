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

const bodyOf = (api: ReturnType<typeof fakeApi>, method: string, path: string) =>
  JSON.parse(
    String(
      api.mock.calls.findLast(
        ([url, init]) => String(url).endsWith(path) && init?.method === method,
      )?.[1]?.body,
    ),
  );

const policy = (body: string, version = 1) =>
  json({ version, body, publishedAt: '2026-12-17T00:00:00Z' });

describe('the policies (FR-21.1, FR-21.2)', () => {
  it('FR-21.1 anyone can read the privacy policy and terms, linked from the public pages', async () => {
    fakeApi({
      ...signedInAs(null),
      'GET /api/v1/privacy': policy('<h2>1. What we keep</h2><p>Only what we need.</p>'),
      'GET /api/v1/public/events': json({ events: [] }),
    });
    const user = userEvent.setup();
    const { container } = renderApp('/');
    await user.click(await screen.findByRole('link', { name: 'Privacy policy' }));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Privacy policy' }),
    ).toBeInTheDocument();
    expect(await screen.findByText('Only what we need.')).toBeInTheDocument();
    await expectNoAxeViolations(container);
  });

  it('FR-21.2 a member asked to accept changed terms sees them first, and carries on after accepting', async () => {
    let accepted = false;
    const api = fakeApi({
      'GET /api/v1/auth/session': () =>
        Response.json({ user: testUser(accepted ? {} : { termsNeeded: true }) }),
      'GET /api/health': json({ status: 'ok', app: 'HamComms', database: 'ok' }),
      'GET /api/v1/terms': policy('<p>Volunteer responsibly, version two.</p>', 2),
      'POST /api/v1/terms/accept': () => {
        accepted = true;
        return Response.json({ ok: true });
      },
    });
    const user = userEvent.setup();
    const { container } = renderApp('/events');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'The terms of use have changed' }),
    ).toBeInTheDocument();
    await expectNoAxeViolations(container);
    const button = screen.getByRole('button', { name: 'Accept and continue' });
    expect(button).toBeDisabled();
    await user.click(
      screen.getByRole('checkbox', { name: /accept the terms of use \(version 2\)/ }),
    );
    await user.click(button);
    expect(await screen.findByRole('heading', { level: 1, name: 'Home' })).toBeInTheDocument();
    expect(bodyOf(api, 'POST', '/terms/accept')).toEqual({ version: 2 });
  });
});

describe('your data (FR-21.3–FR-21.5)', () => {
  const profileHandlers = {
    'GET /api/v1/profile': json({
      profile: {
        id: 'user-1',
        email: 'parker@example.org',
        kind: 'operator',
        fullName: 'Parker Operator',
        callsign: 'N2OPA',
        mobilePhone: null,
        secondaryPhone: null,
        mailingAddress: null,
        tshirtSize: null,
        licenseClass: null,
        emergencyContactName: null,
        emergencyContactPhone: null,
        contactSharing: false,
        groupContactSharing: false,
        themePreference: 'system',
        previousCallsigns: [],
        homeLocation: null,
        distanceUnit: null,
        operatorSearchOptIn: false,
      },
    }),
    'GET /api/v1/settings': json({
      organizationName: 'HamComms',
      tshirtSizes: ['M'],
      defaultTimeZone: 'UTC',
    }),
    'GET /api/v1/auth/mfa': json({
      enabled: false,
      totp: false,
      securityKeys: [],
      recoveryCodesLeft: 0,
      required: false,
    }),
  };

  it('FR-21.3 FR-21.4 downloads my data, and closes my account with my password', async () => {
    const api = fakeApi({
      ...signedInAs(testUser()),
      ...profileHandlers,
      'GET /api/v1/profile/close': json({ blocked: null }),
      'POST /api/v1/profile/close': (body) =>
        (body as { password: string }).password === 'right-password'
          ? Response.json({ ok: true })
          : Response.json(
              {
                error: {
                  code: 'WRONG_PASSWORD',
                  message: 'That password isn’t right.',
                  fields: { password: 'That password isn’t right.' },
                },
              },
              { status: 400 },
            ),
      'GET /api/v1/public/events': json({ events: [] }),
    });
    const user = userEvent.setup();
    const { container } = renderApp('/profile/security');
    const section = within(await screen.findByRole('region', { name: 'Your data' }));
    expect(section.getByRole('link', { name: 'Download my data' })).toHaveAttribute(
      'href',
      '/api/v1/profile/export',
    );
    await user.click(section.getByRole('button', { name: 'Close my account…' }));
    const form = within(screen.getByRole('form', { name: 'Close my account' }));
    expect(form.getByText(/kept under “Former member”/)).toBeInTheDocument();
    await expectNoAxeViolations(container);
    await user.type(form.getByLabelText('Your password'), 'wrong');
    await user.click(form.getByRole('button', { name: 'Close my account' }));
    expect(await form.findByText('That password isn’t right.')).toBeInTheDocument();
    await user.clear(form.getByLabelText('Your password'));
    await user.type(form.getByLabelText('Your password'), 'right-password');
    await user.click(form.getByRole('button', { name: 'Close my account' }));
    await waitFor(() =>
      expect(bodyOf(api, 'POST', '/profile/close')).toEqual({ password: 'right-password' }),
    );
  });

  it('FR-21.4 says why an account can’t be closed yet', async () => {
    fakeApi({
      ...signedInAs(testUser()),
      ...profileHandlers,
      'GET /api/v1/profile/close': json({
        blocked:
          'They are the only Group Manager of Front Range Volunteers; make someone else one first.',
      }),
    });
    const user = userEvent.setup();
    renderApp('/profile/security');
    await user.click(await screen.findByRole('button', { name: 'Close my account…' }));
    expect(
      await screen.findByText(/only Group Manager of Front Range Volunteers/),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Close my account' })).toBeDisabled();
  });

  it('FR-21.5 reports a member to the Administrators', async () => {
    const api = fakeApi({
      ...signedInAs(testUser()),
      'POST /api/v1/member-reports': json({ ok: true }, 201),
    });
    const user = userEvent.setup();
    const { container } = renderApp('/report?type=member');
    await user.type(await screen.findByLabelText('Their callsign'), 'n3opb');
    await user.type(
      screen.getByLabelText('What happened'),
      'Used my phone number from the team list.',
    );
    await expectNoAxeViolations(container);
    await user.click(screen.getByRole('button', { name: 'Send report' }));
    expect(await screen.findByRole('heading', { name: 'Report sent' })).toBeInTheDocument();
    expect(bodyOf(api, 'POST', '/member-reports')).toEqual({
      subjectType: 'member',
      subject: 'N3OPB',
      explanation: 'Used my phone number from the team list.',
    });
  });
});

describe('for Administrators (FR-15.10, FR-21.5)', () => {
  const admin = testUser({ isAdmin: true, isEventAdmin: true });

  it('FR-15.10 FR-15.11 the retention view lists what is due and acts only on what is ticked', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    const api = fakeApi({
      ...signedInAs(admin),
      'GET /api/v1/admin/retention': json({
        policy: {
          archiveAfterMonths: 12,
          removeAfterYears: 5,
          dormantAfterYears: 3,
          auditKeepYears: 3,
          noticeDays: 30,
        },
        toArchive: [
          {
            id: 'e1',
            name: 'Old Race',
            eventTypeName: 'Foot race',
            startDate: '2024-06-01',
            endDate: '2024-06-01',
            status: 'completed',
          },
        ],
        toRemove: [
          {
            id: 'e2',
            name: 'Ancient Race',
            eventTypeName: 'Foot race',
            startDate: '2019-06-01',
            endDate: '2019-06-01',
            status: 'completed',
            noticeSentAt: '2026-12-01T00:00:00Z',
            removableFrom: '2026-12-31T00:00:00Z',
            removable: false,
          },
        ],
        exempt: [],
        toClose: [],
      }),
      'POST /api/v1/admin/retention/archive': json({ changed: 1 }),
    });
    const user = userEvent.setup();
    const { container } = renderApp('/admin/retention');
    const archive = within(await screen.findByRole('region', { name: /Events due for archiving/ }));
    await expectNoAxeViolations(container);
    // Not removable yet: no box to tick.
    const removal = within(screen.getByRole('region', { name: /due for removal/ }));
    expect(removal.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(removal.getByText(/removable from/)).toBeInTheDocument();
    await user.click(archive.getByRole('checkbox', { name: 'Choose Old Race' }));
    await user.click(archive.getByRole('button', { name: 'Archive (1)' }));
    expect(await screen.findByText('1 archived.')).toBeInTheDocument();
    expect(confirm).toHaveBeenCalled();
    expect(bodyOf(api, 'POST', '/admin/retention/archive')).toEqual({ ids: ['e1'] });
  });

  it('FR-21.5 resolves a member’s report', async () => {
    const api = fakeApi({
      ...signedInAs(admin),
      'GET /api/v1/admin/member-reports': json({
        reports: [
          {
            id: 'r1',
            subjectType: 'member',
            subjectId: 'u2',
            subjectLabel: 'Quinn Operator (N3OPB)',
            explanation: 'Used my phone number.',
            reporter: 'Parker Operator (N2OPA)',
            createdAt: '2026-12-17T10:00:00Z',
            resolvedAt: null,
            resolvedBy: null,
            resolution: null,
          },
        ],
      }),
      'POST /api/v1/admin/member-reports/r1/resolve': json({ ok: true }),
    });
    const user = userEvent.setup();
    const { container } = renderApp('/admin/member-reports');
    const card = within(await screen.findByRole('listitem', { name: /Quinn Operator/ }));
    await expectNoAxeViolations(container);
    await user.type(card.getByLabelText('What was done'), 'Spoke to them.');
    await user.click(card.getByRole('button', { name: 'Mark dealt with' }));
    await waitFor(() =>
      expect(bodyOf(api, 'POST', '/resolve')).toEqual({ resolution: 'Spoke to them.' }),
    );
  });
});

describe('self-reported history (FR-14.6)', () => {
  it('adds an event worked elsewhere, shown as self-reported', async () => {
    let entries: object[] = [];
    const api = fakeApi({
      ...signedInAs(testUser()),
      'GET /api/v1/history/mine': () => Response.json({ entries }),
      'POST /api/v1/history/mine': (body) => {
        entries = [
          {
            id: 'h1',
            source: 'self',
            eventId: null,
            eventName: (body as { eventName: string }).eventName,
            eventDate: '2019-08-01',
            stationName: null,
            startsAt: null,
            endsAt: null,
            timeZone: null,
            attendance: null,
            notes: null,
            eventTypeName: null,
            region: null,
          },
        ];
        return Response.json({ id: 'h1' }, { status: 201 });
      },
    });
    const user = userEvent.setup();
    renderApp('/home/history');
    await user.click(await screen.findByRole('button', { name: 'Add an event worked elsewhere' }));
    const form = within(screen.getByRole('form', { name: 'Add an event worked elsewhere' }));
    await user.type(form.getByLabelText('Event name'), 'County Fair 2019');
    await user.type(form.getByLabelText('Event date'), '2019-08-01');
    await user.click(form.getByRole('button', { name: 'Add to history' }));
    expect(await screen.findByText('Self-reported')).toBeInTheDocument();
    expect(bodyOf(api, 'POST', '/history/mine')).toMatchObject({
      eventName: 'County Fair 2019',
      eventDate: '2019-08-01',
    });
  });
});

describe('navigation for Event Administrators (FR-15.4, FR-16.4)', () => {
  it('lists their archive and audit log under Manage, and nothing from Administration', async () => {
    fakeApi({
      ...signedInAs(testUser({ isEventAdmin: true })),
      'GET /api/v1/requests/mine': json({ requests: [] }),
    });
    renderApp('/manage');
    const records = within(await screen.findByRole('region', { name: 'Records' }));
    expect(records.getByRole('link', { name: 'Archive' })).toHaveAttribute(
      'href',
      '/admin/archive',
    );
    expect(records.getByRole('link', { name: 'Audit log' })).toHaveAttribute(
      'href',
      '/admin/audit',
    );
    expect(screen.queryByRole('link', { name: 'Retention' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Reports from members' })).not.toBeInTheDocument();
    // Their pages link back to Manage; Event Administrators have no Administration item.
    await userEvent.click(records.getByRole('link', { name: 'Archive' }));
    expect(await screen.findByRole('link', { name: '← Manage' })).toHaveAttribute(
      'href',
      '/manage',
    );
    expect(screen.queryByRole('link', { name: 'Administration' })).toBeNull();
    const nav = within(screen.getAllByRole('navigation', { name: 'Main' })[0]!);
    expect(nav.getByRole('link', { name: 'Manage' })).toHaveAttribute('href', '/manage');
  });
});
