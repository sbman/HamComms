import type { ClubApplicationView, GroupDetail, GroupSummary } from '@hamcomms/shared';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { expectNoAxeViolations } from '../../test/axe.ts';
import { EVENT_TYPES } from '../../test/event-fixtures.ts';
import { fakeApi, json, signedInAs, testUser } from '../../test/fake-api.ts';
import { renderApp } from '../../test/render-app.tsx';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const GROUP_ID = '0198a000-0000-7000-8000-0000000000b1';
const bodyOf = (api: ReturnType<typeof fakeApi>, method: string, path: string) =>
  JSON.parse(
    String(
      api.mock.calls.find(
        ([url, init]) => String(url).endsWith(path) && init?.method === method,
      )?.[1]?.body,
    ),
  );

function summary(overrides: Partial<GroupSummary> = {}): GroupSummary {
  return {
    id: GROUP_ID,
    name: 'Front Range Volunteers',
    verifiedClub: false,
    kind: 'team',
    description: 'Rides and parades.',
    countryCode: 'US',
    regionName: 'Colorado',
    county: 'Jefferson County',
    joinPolicy: 'approval',
    memberCount: 3,
    hasLogo: false,
    suspended: false,
    myMembership: null,
    ...overrides,
  };
}

function detail(overrides: Partial<GroupDetail> = {}): GroupDetail {
  return {
    ...summary(),
    website: null,
    contactEmail: null,
    clubCallsign: null,
    suspensionReason: null,
    pendingApplication: null,
    permissions: { manage: false, administer: false, viewMembers: false },
    ...overrides,
  };
}

describe('the group directory (FR-17.8)', () => {
  it('FR-17.23 opens on My Groups; Find Groups lists all groups, verified clubs marked', async () => {
    fakeApi({
      ...signedInAs(testUser({ isEventAdmin: true })),
      // The fake ignores the query, so "your groups" gets the same list.
      'GET /api/v1/groups': json({
        groups: [
          summary(),
          summary({ id: 'club', name: 'Ridgeline ARC', kind: 'club', verifiedClub: true }),
        ],
      }),
    });
    const { container, router } = renderApp('/groups');
    await waitFor(() => expect(router.state.location.pathname).toBe('/groups/mine'));
    const keys = await screen.findByRole('group', { name: 'Groups sections' });
    expect(
      within(keys)
        .getAllByRole('link')
        .map((l) => l.textContent),
    ).toEqual(['F1My Groups', 'F2Find Groups', 'F3New Group']);
    expect(await screen.findByRole('list', { name: 'Your groups' })).toBeInTheDocument();
    // FR-17.16: no separate club application; clubs start as groups.
    expect(screen.queryByRole('link', { name: 'Apply for a club' })).toBeNull();

    await userEvent.click(within(keys).getByRole('link', { name: /Find Groups/ }));
    const list = await screen.findByRole('list', { name: 'All groups' });
    expect(within(list).getByText('Ridgeline ARC')).toBeInTheDocument();
    expect(list).toHaveTextContent('Verified club');
    expect(list).toHaveTextContent('Jefferson County, Colorado, US · 3 members');
    // The part has no page title of its own.
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    await expectNoAxeViolations(container);
  });

  it('FR-17.23 a member in no group opens on Find Groups, without New Group; the old club page opens New Group', async () => {
    fakeApi({ ...signedInAs(testUser()), 'GET /api/v1/groups': json({ groups: [] }) });
    const { router, unmount } = renderApp('/groups');
    await waitFor(() => expect(router.state.location.pathname).toBe('/groups/find'));
    const keys = await screen.findByRole('group', { name: 'Groups sections' });
    expect(within(keys).queryByRole('link', { name: /New Group/ })).toBeNull();
    unmount();

    fakeApi({
      ...signedInAs(testUser({ isEventAdmin: true })),
      'GET /api/v1/groups': json({ groups: [] }),
    });
    const second = renderApp('/groups/apply-club');
    await waitFor(() => expect(second.router.state.location.pathname).toBe('/groups/new'));
  });
});

describe('a group’s page (FR-17.5–FR-17.12)', () => {
  it('FR-11.8 FR-11.9 FR-14.7 Group Managers add helpers and confirm a match; members see helpers', async () => {
    const manager = {
      myMembership: { role: 'manager' as const, status: 'active' as const, notifyEvents: false },
      permissions: { manage: true, administer: false, viewMembers: true },
    };
    const api = fakeApi({
      ...signedInAs(testUser({ isEventAdmin: true })),
      [`GET /api/v1/groups/${GROUP_ID}`]: json({ group: detail(manager) }),
      [`GET /api/v1/groups/${GROUP_ID}/events`]: json({ events: [] }),
      [`GET /api/v1/groups/${GROUP_ID}/members`]: json({ members: [] }),
      [`GET /api/v1/groups/${GROUP_ID}/helpers`]: json({
        helpers: [
          {
            id: 'h1',
            fullName: 'Jordan Helper',
            callsign: 'N0HELP',
            mobilePhone: '(555) 010-0190',
            notes: 'Sets up the canopy.',
            gear: [{ categoryId: 'c1', categoryName: 'Battery', description: null, quantity: 2 }],
          },
        ],
      }),
      [`GET /api/v1/groups/${GROUP_ID}/helper-matches`]: json({
        matches: [
          {
            id: 'm1',
            helper: { id: 'h1', fullName: 'Jordan Helper', callsign: 'N0HELP' },
            member: { id: 'u9', fullName: 'Jordan Newmember', callsign: 'N0HELP' },
            createdAt: '2026-12-19T00:00:00.000Z',
          },
        ],
      }),
      [`POST /api/v1/groups/${GROUP_ID}/helper-matches/m1`]: json({ moved: 1 }),
      [`POST /api/v1/groups/${GROUP_ID}/helpers`]: json({ id: 'h2' }, 201),
      'GET /api/v1/gear-categories': json({ categories: [] }),
    });
    const { container } = renderApp(`/groups/${GROUP_ID}`);
    const panel = await screen.findByRole('region', { name: 'Helpers not on HamComms' });
    const list = await within(panel).findByRole('list', { name: /Helpers of/ });
    expect(list).toHaveTextContent('Jordan Helper');
    expect(list).toHaveTextContent('Brings: 2 × Battery');
    await expectNoAxeViolations(container);

    await userEvent.click(await within(panel).findByRole('button', { name: /Same person/ }));
    await waitFor(() =>
      expect(bodyOf(api, 'POST', '/helper-matches/m1')).toEqual({ confirm: true }),
    );

    await userEvent.click(within(panel).getByRole('button', { name: 'Add a helper' }));
    const form = within(panel).getByRole('form', { name: 'Add a helper' });
    await userEvent.type(within(form).getByLabelText('Name'), 'Casey Setup');
    await userEvent.click(within(form).getByRole('button', { name: 'Add helper' }));
    await waitFor(() =>
      expect(bodyOf(api, 'POST', `/groups/${GROUP_ID}/helpers`)).toMatchObject({
        fullName: 'Casey Setup',
        gear: [],
      }),
    );
  });

  it('FR-17.22 a team’s Group Manager finds becoming a verified club at the top of the page', async () => {
    const manager = {
      myMembership: { role: 'manager' as const, status: 'active' as const, notifyEvents: false },
      permissions: { manage: true, administer: false, viewMembers: true },
    };
    fakeApi({
      ...signedInAs(testUser({ isEventAdmin: true })),
      [`GET /api/v1/groups/${GROUP_ID}`]: json({ group: detail(manager) }),
      [`GET /api/v1/groups/${GROUP_ID}/events`]: json({ events: [] }),
      [`GET /api/v1/groups/${GROUP_ID}/members`]: json({ members: [] }),
      'GET /api/v1/groups': json({ groups: [summary(manager)] }),
    });
    const { container, unmount } = renderApp(`/groups/${GROUP_ID}`);
    const panel = await screen.findByRole('region', { name: 'Become a verified club' });
    expect(
      within(panel).getByRole('button', { name: 'Apply to be a verified club' }),
    ).toBeInTheDocument();
    // It comes before the rest of the page, and isn't repeated under Manage the group.
    expect(screen.getAllByRole('region')[0]).toBe(panel);
    expect(screen.getAllByRole('button', { name: 'Apply to be a verified club' })).toHaveLength(1);
    await expectNoAxeViolations(container);
    unmount();

    renderApp('/groups/mine');
    expect(
      await screen.findByText(/Does a team you manage represent an established club/),
    ).toBeInTheDocument();
  });

  it('FR-17.22 members who don’t manage the team, and verified clubs, have no such panel', async () => {
    fakeApi({
      ...signedInAs(testUser()),
      [`GET /api/v1/groups/${GROUP_ID}`]: json({ group: detail() }),
      [`GET /api/v1/groups/${GROUP_ID}/events`]: json({ events: [] }),
    });
    renderApp(`/groups/${GROUP_ID}`);
    expect(await screen.findByRole('region', { name: 'About' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Become a verified club' })).toBeNull();
  });

  it('FR-17.5 an operator asks to join', async () => {
    const api = fakeApi({
      ...signedInAs(testUser()),
      [`GET /api/v1/groups/${GROUP_ID}`]: json({ group: detail() }),
      [`GET /api/v1/groups/${GROUP_ID}/events`]: json({ events: [] }),
      [`POST /api/v1/groups/${GROUP_ID}/membership`]: json({ status: 'pending' }),
    });
    const { container } = renderApp(`/groups/${GROUP_ID}`);
    await userEvent.click(await screen.findByRole('button', { name: 'Ask to join' }));
    await waitFor(() =>
      expect(
        api.mock.calls.some(
          ([url, init]) => String(url).endsWith('/membership') && init?.method === 'POST',
        ),
      ).toBe(true),
    );
    await expectNoAxeViolations(container);
  });

  it('FR-17.3 FR-17.6 a Group Manager approves a request and invites by callsign', async () => {
    const api = fakeApi({
      ...signedInAs(testUser({ id: 'me', isEventAdmin: true })),
      [`GET /api/v1/groups/${GROUP_ID}`]: json({
        group: detail({
          myMembership: { role: 'manager', status: 'active', notifyEvents: false },
          permissions: { manage: true, administer: false, viewMembers: true },
        }),
      }),
      [`GET /api/v1/groups/${GROUP_ID}/events`]: json({ events: [] }),
      [`GET /api/v1/groups/${GROUP_ID}/members`]: json({
        members: [
          {
            id: 'me',
            fullName: 'Ellis Eventadmin',
            callsign: 'N1EVA',
            role: 'manager',
            status: 'active',
          },
          {
            id: 'p',
            fullName: 'Parker Operator',
            callsign: 'N2OPA',
            role: 'member',
            status: 'pending',
          },
        ],
      }),
      [`POST /api/v1/groups/${GROUP_ID}/members/p/approve`]: json({ ok: true }),
      [`POST /api/v1/groups/${GROUP_ID}/invitations`]: json({ invited: 1, newPeople: 1 }, 201),
    });
    const { container } = renderApp(`/groups/${GROUP_ID}`);
    const members = await screen.findByRole('list', { name: 'Members' });
    expect(members).toHaveTextContent('Asked to join');
    await expectNoAxeViolations(container);
    await userEvent.click(within(members).getByRole('button', { name: 'Approve Parker Operator' }));
    await userEvent.type(
      screen.getByLabelText('Invite people by callsign or email'),
      'n3opb new@example.org',
    );
    await userEvent.click(
      within(screen.getByRole('form', { name: 'Invite members' })).getByRole('button', {
        name: 'Send invitations',
      }),
    );
    expect(
      await screen.findByText(
        'Invited 1 member and invited 1 new person to HamComms; we emailed them.',
      ),
    ).toBeInTheDocument();
    expect(bodyOf(api, 'POST', `/groups/${GROUP_ID}/invitations`)).toEqual({
      people: ['n3opb', 'new@example.org'],
    });
  });

  it('FR-17.5 offers the invite-only setting, and no join button to people not invited', async () => {
    fakeApi({
      ...signedInAs(testUser({ isAdmin: true, isEventAdmin: true })),
      [`GET /api/v1/groups/${GROUP_ID}`]: json({
        group: detail({
          joinPolicy: 'invite',
          permissions: { manage: true, administer: true, viewMembers: true },
        }),
      }),
      [`GET /api/v1/groups/${GROUP_ID}/events`]: json({ events: [] }),
      [`GET /api/v1/groups/${GROUP_ID}/members`]: json({ members: [] }),
    });
    renderApp(`/groups/${GROUP_ID}`);
    const box = await screen.findByRole('region', { name: 'Your membership' });
    expect(box).toHaveTextContent('invite only');
    expect(within(box).queryByRole('button')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Edit details' }));
    expect(screen.getByRole('radio', { name: /Invite only/ })).toBeChecked();
  });

  it('FR-17.15 shows a verified club, with its callsign', async () => {
    fakeApi({
      ...signedInAs(testUser()),
      [`GET /api/v1/groups/${GROUP_ID}`]: json({
        group: detail({
          name: 'Ridgeline ARC',
          kind: 'club',
          verifiedClub: true,
          clubCallsign: 'N0RRC',
        }),
      }),
      [`GET /api/v1/groups/${GROUP_ID}/events`]: json({ events: [] }),
    });
    renderApp(`/groups/${GROUP_ID}`);
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Ridgeline ARC' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Verified club')).toBeInTheDocument();
    expect(screen.getByText('N0RRC')).toBeInTheDocument();
  });
});

const application: ClubApplicationView = {
  id: 'app-1',
  kind: 'new',
  status: 'pending',
  group: { id: GROUP_ID, name: 'Canyon Valley ARC', kind: 'team' },
  applicant: 'Rowan Eventadmin',
  clubName: 'Canyon Valley ARC',
  clubCallsign: 'N0CVA',
  website: 'https://cva.example.org',
  countryCode: 'US',
  regionName: 'Colorado',
  county: 'Mesa County',
  representativeName: 'Sam Secretary',
  representativeRole: 'Club secretary',
  representativeEmail: 'secretary@cva.example.org',
  representativePhone: null,
  note: null,
  verificationMethod: null,
  verificationNotes: null,
  confirmation: null,
  decidedBy: null,
  decidedAt: null,
  declineReason: null,
  createdAt: '2026-12-17T00:00:00.000Z',
};

describe('club applications (FR-17.16–FR-17.21)', () => {
  it('FR-17.17 an Administrator asks the club, then approves with a record of how it was verified', async () => {
    const api = fakeApi({
      ...signedInAs(testUser({ isAdmin: true, isEventAdmin: true })),
      'GET /api/v1/admin/club-applications/app-1': json({ application }),
      'POST /api/v1/admin/club-applications/app-1/confirmation': json({ ok: true }),
      'POST /api/v1/admin/club-applications/app-1/decision': json({ ok: true }),
    });
    const { container } = renderApp('/admin/clubs/app-1');
    await screen.findByRole('heading', { level: 1, name: 'Canyon Valley ARC' });
    await expectNoAxeViolations(container);
    const ask = screen.getByRole('form', { name: 'Ask the club' });
    await userEvent.type(
      within(ask).getByLabelText('Club’s email address'),
      'president@cva.example.org',
    );
    await userEvent.click(within(ask).getByRole('button', { name: 'Send confirmation request' }));
    expect(await screen.findByText('Confirmation request sent.')).toBeInTheDocument();
    const approve = screen.getByRole('form', { name: 'Approve' });
    expect(within(approve).getByRole('button', { name: 'Approve' })).toBeDisabled();
    await userEvent.type(
      within(approve).getByLabelText('How you confirmed it with the club'),
      'Phoned the president',
    );
    await userEvent.type(
      within(approve).getByLabelText('Where the contact details came from, and notes'),
      'Club website',
    );
    await userEvent.click(within(approve).getByRole('button', { name: 'Approve' }));
    await waitFor(() =>
      expect(bodyOf(api, 'POST', '/club-applications/app-1/decision')).toEqual({
        decision: 'approve',
        verificationMethod: 'Phoned the president',
        verificationNotes: 'Club website',
      }),
    );
  });

  it('FR-17.18 the representative confirms from the emailed link, without an account', async () => {
    const api = fakeApi({
      ...signedInAs(null),
      'GET /api/v1/club-confirmations': json({
        clubName: 'Canyon Valley ARC',
        applicant: 'Rowan Eventadmin',
        answered: null,
        open: true,
      }),
      'POST /api/v1/club-confirmations': json({ ok: true }),
    });
    const { container } = renderApp('/club-confirmation?token=abc');
    await userEvent.click(await screen.findByRole('button', { name: 'Yes, the club is involved' }));
    await waitFor(() =>
      expect(bodyOf(api, 'POST', '/api/v1/club-confirmations')).toEqual({
        token: 'abc',
        answer: 'confirmed',
      }),
    );
    await expectNoAxeViolations(container);
  });
});

describe('Group visibility in the event form (FR-4.19, FR-17.10)', () => {
  it('offers the groups you manage, to own the event and to limit who sees it', async () => {
    const api = fakeApi({
      ...signedInAs(testUser({ isEventAdmin: true })),
      'GET /api/v1/settings': json({ defaultTimeZone: 'UTC', tshirtSizes: [] }),
      'GET /api/v1/event-types': json(EVENT_TYPES),
      'GET /api/v1/groups': json({
        groups: [
          summary({ myMembership: { role: 'manager', status: 'active', notifyEvents: false } }),
        ],
      }),
      'POST /api/v1/events': json({ id: 'new-event' }, 201),
    });
    renderApp('/events/new');
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText('Event name'), 'Team Field Day');
    await user.selectOptions(screen.getByLabelText('Kind of event'), 'Foot race');
    await user.selectOptions(await screen.findByLabelText('Run it as'), 'Front Range Volunteers');
    await user.click(screen.getByRole('radio', { name: /^Group/ }));
    await user.selectOptions(screen.getByLabelText('Group'), 'Front Range Volunteers');
    await user.click(screen.getByRole('button', { name: 'Create event' }));
    await waitFor(() =>
      expect(bodyOf(api, 'POST', '/api/v1/events')).toMatchObject({
        ownerGroupId: GROUP_ID,
        visibility: 'group',
        visibleGroupId: GROUP_ID,
      }),
    );
  });
});
