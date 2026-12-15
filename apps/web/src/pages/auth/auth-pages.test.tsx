import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { safeNext } from '../../lib/auth.ts';
import { expectNoAxeViolations } from '../../test/axe.ts';
import { fakeApi, json, signedInAs, testUser } from '../../test/fake-api.ts';
import { renderApp } from '../../test/render-app.tsx';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('sign-in page', () => {
  it('checks the form before sending it', async () => {
    const api = fakeApi(signedInAs(null));
    const { container } = renderApp('/login');

    await userEvent.click(await screen.findByRole('button', { name: 'Sign in' }));

    expect(await screen.findByText('Enter a valid email address.')).toBeInTheDocument();
    expect(screen.getByText('Enter your password.')).toBeInTheDocument();
    expect(api.mock.calls.some(([url]) => String(url).includes('/login'))).toBe(false);
    await expectNoAxeViolations(container);
  });

  it('shows the server’s message when sign-in fails', async () => {
    fakeApi({
      ...signedInAs(null),
      'POST /api/v1/auth/login': json(
        { error: { code: 'INVALID_CREDENTIALS', message: 'Email or password is incorrect.' } },
        401,
      ),
    });
    renderApp('/login');

    await userEvent.type(await screen.findByLabelText('Email'), 'n0call@example.org');
    await userEvent.type(screen.getByLabelText('Password'), 'wrong password');
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Email or password is incorrect.');
  });

  it('signs in and goes to the page the user was heading for', async () => {
    const api = fakeApi({
      ...signedInAs(null),
      'POST /api/v1/auth/login': json({ user: testUser() }),
    });
    const { router } = renderApp('/login?next=%2Fprofile');

    await userEvent.type(await screen.findByLabelText('Email'), ' Parker@Example.org ');
    await userEvent.type(screen.getByLabelText('Password'), 'correct horse battery');
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(await screen.findByRole('heading', { level: 1, name: 'Profile' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/profile');
    const loginCall = api.mock.calls.find(([url]) => String(url).includes('/login'));
    expect(JSON.parse(String(loginCall?.[1]?.body))).toEqual({
      email: 'parker@example.org',
      password: 'correct horse battery',
    });
  });

  it('only returns to pages on this site after sign-in', () => {
    expect(safeNext('/races')).toBe('/races');
    expect(safeNext('//evil.example.org')).toBe('/mine');
    expect(safeNext('https://evil.example.org')).toBe('/mine');
    expect(safeNext(null)).toBe('/mine');
  });
});

describe('accept invitation page (FR-3.7)', () => {
  const lookup = (role: string) =>
    json({
      email: 'new@example.org',
      role,
      roleLabel: role === 'organizer' ? 'Race Organizer' : 'Operator',
      organizationName: 'County ARES',
      races: role === 'organizer' ? [{ id: 'r1', name: 'Ridgeline 100K' }] : [],
      expiresAt: '2027-01-01T00:00:00Z',
    });

  it('asks operators for callsign, phone and the contact-sharing choice (off by default)', async () => {
    fakeApi({ ...signedInAs(null), 'GET /api/v1/invitations/lookup': lookup('operator') });
    const { container } = renderApp('/accept-invitation?token=abc');

    expect(await screen.findByLabelText('Callsign')).toBeInTheDocument();
    expect(screen.getByLabelText('Mobile phone')).toBeInTheDocument();
    expect(
      screen.getByRole('switch', { name: 'Share my phone and email with my race team' }),
    ).toHaveAttribute('aria-checked', 'false');
    await expectNoAxeViolations(container);
  });

  it('marks the email as the sign-in name, so password managers save the right username', async () => {
    fakeApi({ ...signedInAs(null), 'GET /api/v1/invitations/lookup': lookup('operator') });
    renderApp('/accept-invitation?token=abc');
    const email = await screen.findByLabelText('Email');
    expect(email).toHaveAttribute('autocomplete', 'username');
    expect(email).toHaveAttribute('type', 'email');
    expect(screen.getByLabelText('Mobile phone')).toHaveAttribute('autocomplete', 'tel');
    for (const field of [
      screen.getByLabelText('Password'),
      screen.getByLabelText('Confirm password'),
    ])
      expect(field).toHaveAttribute('autocomplete', 'new-password');
  });

  it('does not ask Race Organizers for operator details', async () => {
    fakeApi({ ...signedInAs(null), 'GET /api/v1/invitations/lookup': lookup('organizer') });
    renderApp('/accept-invitation?token=abc');

    expect(await screen.findByText(/Ridgeline 100K/)).toBeInTheDocument();
    expect(screen.queryByLabelText('Callsign')).not.toBeInTheDocument();
  });

  it('checks that the passwords match and sends the details', async () => {
    const api = fakeApi({
      ...signedInAs(null),
      'GET /api/v1/invitations/lookup': lookup('operator'),
      'POST /api/v1/invitations/accept': json({ user: testUser() }, 201),
    });
    renderApp('/accept-invitation?token=abc');

    await userEvent.type(await screen.findByLabelText('Full name'), 'Parker Operator');
    await userEvent.type(screen.getByLabelText('Callsign'), 'n2opa');
    await userEvent.type(screen.getByLabelText('Mobile phone'), '(555) 010-0101');
    await userEvent.type(screen.getByLabelText('Password'), 'a-good-long-password');
    await userEvent.type(screen.getByLabelText('Confirm password'), 'a-different-password');
    await userEvent.click(screen.getByRole('button', { name: 'Create account' }));
    expect(await screen.findByText('The passwords don’t match.')).toBeInTheDocument();

    await userEvent.clear(screen.getByLabelText('Confirm password'));
    await userEvent.type(screen.getByLabelText('Confirm password'), 'a-good-long-password');
    await userEvent.click(screen.getByRole('switch'));
    await userEvent.click(screen.getByRole('button', { name: 'Create account' }));

    expect(await screen.findByRole('heading', { level: 1, name: 'Mine' })).toBeInTheDocument();
    const call = api.mock.calls.find(([url]) => String(url).includes('/accept'));
    expect(JSON.parse(String(call?.[1]?.body))).toEqual({
      token: 'abc',
      fullName: 'Parker Operator',
      password: 'a-good-long-password',
      callsign: 'N2OPA',
      mobilePhone: '(555) 010-0101',
      contactSharing: true,
    });
  });

  it('explains an invalid or expired link', async () => {
    fakeApi({
      ...signedInAs(null),
      'GET /api/v1/invitations/lookup': json(
        {
          error: {
            code: 'INVITATION_INVALID',
            message: 'This invitation link is invalid or has expired.',
          },
        },
        404,
      ),
    });
    renderApp('/accept-invitation?token=old');

    expect(await screen.findByRole('alert')).toHaveTextContent('invalid or has expired');
  });
});

describe('development role switcher (TR-12.5)', () => {
  it('signs in as a seeded user with one click', async () => {
    const api = fakeApi({
      ...signedInAs(null),
      'GET /api/dev/personas': json({
        personas: [
          {
            id: 'p1',
            fullName: 'Avery Admin',
            callsign: 'N0ADM',
            email: 'admin@raceorg.test',
            roleLabel: 'Administrator',
          },
        ],
      }),
      'POST /api/dev/login-as': json({
        user: testUser({ id: 'p1', isAdmin: true, fullName: 'Avery Admin' }),
      }),
    });
    renderApp('/login');

    await userEvent.click(await screen.findByText('Signed out'));
    await userEvent.click(screen.getByRole('button', { name: /Avery Admin/ }));

    expect(await screen.findByRole('heading', { level: 1, name: 'Mine' })).toBeInTheDocument();
    const call = api.mock.calls.find(([url]) => String(url).includes('/login-as'));
    expect(JSON.parse(String(call?.[1]?.body))).toEqual({ userId: 'p1' });
  });

  it('stays hidden when the API has the switcher turned off', async () => {
    fakeApi(signedInAs(null)); // /api/dev/personas → 404
    renderApp('/login');

    await screen.findByRole('heading', { name: 'Sign in' });
    expect(screen.queryByText('Signed out')).not.toBeInTheDocument();
  });
});
