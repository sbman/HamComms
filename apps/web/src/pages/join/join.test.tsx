import type { InvitationRequestView } from '@hamcomms/shared';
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

const REQUEST_ID = '0198a000-0000-7000-8000-0000000000c1';
const bodyOf = (api: ReturnType<typeof fakeApi>, method: string, path: string) =>
  JSON.parse(
    String(
      api.mock.calls.find(
        ([url, init]) => String(url).endsWith(path) && init?.method === method,
      )?.[1]?.body,
    ),
  );

describe('requesting an invitation (FR-18.1, FR-18.2)', () => {
  it('is linked from the sign-in page', async () => {
    fakeApi(signedInAs(null));
    renderApp('/login');
    expect(await screen.findByRole('link', { name: 'request an invitation' })).toHaveAttribute(
      'href',
      '/request-invitation',
    );
  });

  it('FR-18.1 FR-18.11 sends the request, with the bot trap empty and out of sight', async () => {
    const api = fakeApi({
      ...signedInAs(null),
      'POST /api/v1/invitation-requests': json({ ok: true }, 202),
    });
    const user = userEvent.setup();
    const { container } = renderApp('/request-invitation');
    await screen.findByRole('heading', { name: 'Request an invitation' });
    await expectNoAxeViolations(container);
    // The trap isn't reachable by people, keyboards or screen readers.
    expect(screen.queryByRole('textbox', { name: 'Website' })).not.toBeInTheDocument();

    // A first guess from the browser's language.
    expect(screen.getByLabelText('Country of your licence')).toHaveValue('US');
    await user.click(screen.getByRole('button', { name: 'Send request' }));
    expect(await screen.findAllByRole('alert')).not.toHaveLength(0);
    expect(api.mock.calls.some(([url]) => String(url).includes('invitation-requests'))).toBe(false);

    await user.type(screen.getByLabelText('Full name'), 'Parker Operator');
    await user.type(screen.getByLabelText('Callsign'), 'n2opa');
    await user.type(screen.getByLabelText('Email'), 'parker@example.org');
    await user.selectOptions(screen.getByLabelText('Country of your licence'), 'CA');
    await user.type(screen.getByLabelText('A member who knows you (optional)'), 'n0vch');
    await user.click(screen.getByRole('button', { name: 'Send request' }));
    expect(await screen.findByRole('heading', { name: 'Check your email' })).toBeInTheDocument();
    expect(bodyOf(api, 'POST', '/invitation-requests')).toEqual({
      fullName: 'Parker Operator',
      callsign: 'N2OPA',
      email: 'parker@example.org',
      countryCode: 'CA',
      voucherCallsign: 'N0VCH',
      note: null,
      website: '',
    });
  });

  it('FR-18.2 the emailed link confirms the request once', async () => {
    const api = fakeApi({
      ...signedInAs(null),
      'POST /api/v1/invitation-requests/confirm': json({ ok: true }),
    });
    renderApp('/request-invitation/confirm?token=tok');
    expect(await screen.findByRole('heading', { name: 'Thank you' })).toBeInTheDocument();
    expect(bodyOf(api, 'POST', '/invitation-requests/confirm')).toEqual({ token: 'tok' });
    expect(api.mock.calls.filter(([url]) => String(url).endsWith('/confirm'))).toHaveLength(1);
  });

  it('FR-18.2 explains a link that no longer works', async () => {
    fakeApi({
      ...signedInAs(null),
      'POST /api/v1/invitation-requests/confirm': json(
        { error: { code: 'NOT_FOUND', message: 'This link isn’t valid. It may have expired.' } },
        404,
      ),
    });
    renderApp('/request-invitation/confirm?token=old');
    expect(
      await screen.findByText('This link isn’t valid. It may have expired.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ask again' })).toBeInTheDocument();
  });
});

describe('vouching (FR-18.6)', () => {
  const waiting = {
    requests: [
      {
        id: REQUEST_ID,
        fullName: 'Quinn Newcomer',
        callsign: 'VE3OPA',
        countryCode: 'CA',
        note: 'We worked the Harbour Lights Parade together.',
        createdAt: '2026-12-10T12:00:00Z',
      },
    ],
  };

  it('shows a notice on Mine, and the member vouches from the Vouch page', async () => {
    let answered = false;
    const api = fakeApi({
      ...signedInAs(testUser()),
      'GET /api/v1/vouch-requests': () => Response.json(answered ? { requests: [] } : waiting),
      [`POST /api/v1/vouch-requests/${REQUEST_ID}`]: () => {
        answered = true;
        return Response.json({ ok: true });
      },
    });
    const user = userEvent.setup();
    const { container } = renderApp('/mine');
    expect(
      await screen.findByText(/Quinn Newcomer asked you to vouch for them/),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('link', { name: 'Vouch or decline' }));

    expect(
      await screen.findByText('We worked the Harbour Lights Parade together.'),
    ).toBeInTheDocument();
    await expectNoAxeViolations(container);
    await user.click(screen.getByRole('button', { name: 'Vouch for Quinn Newcomer' }));
    expect(
      await screen.findByText('Nobody is waiting for you to vouch for them'),
    ).toBeInTheDocument();
    expect(bodyOf(api, 'POST', `/vouch-requests/${REQUEST_ID}`)).toEqual({ vouch: true });
  });
});

describe('the review queue (FR-18.7)', () => {
  const admin = testUser({ isAdmin: true, isEventAdmin: true });
  const request: InvitationRequestView = {
    id: REQUEST_ID,
    fullName: 'Pat Volunteer',
    callsign: 'N2OPA',
    email: 'pat@example.org',
    countryCode: 'US',
    voucherCallsign: 'N0VCH',
    note: null,
    status: 'review',
    licence: { source: 'callook', result: 'name_mismatch', name: 'PARKER Q OPERATOR' },
    voucher: { name: 'Val Voucher', callsign: 'N0VCH' },
    voucherAnswer: 'declined',
    callsignTaken: false,
    approvalMethod: null,
    decidedBy: null,
    decidedAt: null,
    declineReason: null,
    createdAt: '2026-12-10T12:00:00Z',
  };

  it('shows what the checks found, and declines with a reason', async () => {
    const api = fakeApi({
      ...signedInAs(admin),
      'GET /api/v1/admin/invitation-requests': json({ requests: [request] }),
      [`POST /api/v1/admin/invitation-requests/${REQUEST_ID}/decision`]: json({ ok: true }),
    });
    const user = userEvent.setup();
    const { container } = renderApp('/admin/requests');
    const card = within(await screen.findByRole('listitem', { name: /Pat Volunteer/ }));
    expect(card.getByText(/Licence found, but the name doesn’t match/)).toBeInTheDocument();
    expect(card.getByText(/PARKER Q OPERATOR/)).toBeInTheDocument();
    expect(card.getByText(/Declined: doesn’t know them/)).toBeInTheDocument();
    await expectNoAxeViolations(container);

    await user.click(card.getByRole('button', { name: 'Decline… Pat Volunteer' }));
    await user.type(card.getByLabelText('Reason (optional, sent to them)'), 'Not a match.');
    await user.click(card.getByRole('button', { name: 'Decline Pat Volunteer' }));
    await vi.waitFor(() =>
      expect(bodyOf(api, 'POST', `/invitation-requests/${REQUEST_ID}/decision`)).toEqual({
        decision: 'decline',
        reason: 'Not a match.',
      }),
    );
  });

  it('won’t approve a callsign a member already has', async () => {
    fakeApi({
      ...signedInAs(admin),
      'GET /api/v1/admin/invitation-requests': json({
        requests: [{ ...request, callsignTaken: true }],
      }),
    });
    renderApp('/admin/requests');
    expect(await screen.findByText(/A member already has the callsign N2OPA/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Approve and invite Pat Volunteer' })).toBeDisabled();
  });
});

describe('member invitations (FR-3.12)', () => {
  it('any Operator can open Invitations and invite Operators', async () => {
    fakeApi({
      ...signedInAs(testUser()),
      'GET /api/v1/invitations': json({ invitations: [] }),
      'GET /api/v1/events': json({ events: [] }),
    });
    renderApp('/admin/invitations');
    expect(await screen.findByText(/counts as vouching for them/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Invite people' })).toBeInTheDocument();
    const role = screen.getByLabelText('Role');
    expect(
      within(role)
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual(['Operator']);
  });
});

describe('callsign changes (FR-7.14–FR-7.16)', () => {
  it('Administrators see earlier callsigns and the licence check of each change', async () => {
    const admin = testUser({ isAdmin: true, isEventAdmin: true });
    fakeApi({
      ...signedInAs(admin),
      'GET /api/v1/settings': json({
        organizationName: 'HamComms',
        tshirtSizes: ['M', 'L'],
        defaultTimeZone: 'UTC',
      }),
      'GET /api/v1/operators/op-1': json({
        profile: {
          id: 'op-1',
          email: 'parker@example.org',
          kind: 'operator',
          fullName: 'Parker Operator',
          callsign: 'N2NEW',
          mobilePhone: null,
          secondaryPhone: null,
          mailingAddress: null,
          tshirtSize: null,
          licenseClass: 'General',
          emergencyContactName: null,
          emergencyContactPhone: null,
          contactSharing: false,
          groupContactSharing: false,
          themePreference: 'system',
          previousCallsigns: ['N2OPA'],
        },
        gear: [],
        callsignHistory: [
          {
            oldCallsign: 'N2OPA',
            newCallsign: 'N2NEW',
            changedAt: '2026-12-10T12:00:00Z',
            changedBy: 'themselves',
            licence: {
              result: 'name_mismatch',
              source: 'callook',
              name: 'SOMEONE ELSE',
              checkedAt: '2026-12-10T12:00:05Z',
            },
          },
        ],
      }),
      'GET /api/v1/admin/operators/op-1/history': json({ entries: [], attendance: [] }),
    });
    const { container } = renderApp('/admin/operators/op-1');
    const history = within(await screen.findByRole('region', { name: 'Callsign history' }));
    expect(history.getByText(/changed by themselves/)).toBeInTheDocument();
    expect(history.getByText(/the name doesn’t match/)).toBeInTheDocument();
    expect(history.getByText(/SOMEONE ELSE/)).toBeInTheDocument();
    expect(screen.getAllByText(/Formerly N2OPA/i).length).toBeGreaterThan(0);
    await expectNoAxeViolations(container);
  });
});
