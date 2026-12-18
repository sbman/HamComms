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
    expect(safeNext('/events')).toBe('/events');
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
      roleLabel: role === 'organizer' ? 'Event Organizer' : 'Operator',
      organizationName: 'County ARES',
      events: role === 'organizer' ? [{ id: 'r1', name: 'Ridgeline 100K' }] : [],
      expiresAt: '2027-01-01T00:00:00Z',
      tshirtSizes: ['S', 'M', 'L'],
    });
  const passwordOk = { 'POST /api/v1/invitations/check-password': json({ ok: true }) };
  // FR-21.2: the terms of use shown on the first screen.
  const termsOk = {
    'GET /api/v1/terms': json({
      version: 3,
      body: '<h2>Terms of use</h2><p>Volunteer responsibly.</p>',
      publishedAt: '2026-12-01T00:00:00Z',
    }),
  };
  const termsBox = () => screen.getByRole('checkbox', { name: /accept the terms of use/ });

  /** Fills in the first screen and continues to the profile screen. */
  async function choosePassword(password = 'a-good-long-password') {
    const email = await screen.findByLabelText('Email');
    if (!(email as HTMLInputElement).value) await userEvent.type(email, 'new@example.org');
    await userEvent.type(screen.getByLabelText('Password'), password);
    await userEvent.type(screen.getByLabelText('Confirm password'), password);
    if (!(termsBox() as HTMLInputElement).checked) await userEvent.click(termsBox());
    await userEvent.click(screen.getByRole('button', { name: 'Continue' }));
    await screen.findByRole('heading', { name: 'Step 2 of 2: Your details' });
  }

  it('the first screen is only the email and password, so password managers save the email as the username', async () => {
    fakeApi({
      ...signedInAs(null),
      ...termsOk,
      'GET /api/v1/invitations/lookup': lookup('operator'),
    });
    const { container } = renderApp('/accept-invitation?token=abc');
    expect(
      await screen.findByRole('heading', { name: 'Step 1 of 2: Choose a password' }),
    ).toHaveFocus();
    const email = screen.getByLabelText('Email');
    expect(email).toHaveAttribute('autocomplete', 'username');
    // Typed, not filled in: a read-only or pre-filled email isn't saved as the username.
    expect(email).toHaveValue('');
    expect(email).not.toHaveAttribute('readonly');
    expect(screen.getByText(/sent to, new@example\.org\./)).toBeInTheDocument();
    // Bitwarden saves the username-like field typed in the same form as a new
    // password; the phone number must not be in this form.
    const form = email.closest('form')!;
    expect([...form.querySelectorAll('input')]).toEqual([
      email,
      screen.getByLabelText('Password'),
      screen.getByLabelText('Confirm password'),
      termsBox(),
    ]);
    for (const field of [
      screen.getByLabelText('Password'),
      screen.getByLabelText('Confirm password'),
    ])
      expect(field).toHaveAttribute('autocomplete', 'new-password');
    expect(screen.queryByLabelText('Mobile phone')).not.toBeInTheDocument();
    await expectNoAxeViolations(container);
  });

  it('FR-3.7 FR-21.2 shows the terms of use on the first screen, and they must be accepted', async () => {
    const api = fakeApi({
      ...signedInAs(null),
      ...termsOk,
      'GET /api/v1/invitations/lookup': lookup('operator'),
      ...passwordOk,
    });
    renderApp('/accept-invitation?token=abc');
    expect(
      await screen.findByRole('article', { name: 'Terms of use, version 3' }),
    ).toHaveTextContent('Volunteer responsibly.');
    await userEvent.type(screen.getByLabelText('Email'), 'new@example.org');
    await userEvent.type(screen.getByLabelText('Password'), 'a-good-long-password');
    await userEvent.type(screen.getByLabelText('Confirm password'), 'a-good-long-password');
    await userEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(await screen.findByText('Accept the terms of use to join.')).toBeInTheDocument();
    expect(api.mock.calls.some(([url]) => String(url).includes('check-password'))).toBe(false);
    await userEvent.click(termsBox());
    await userEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(
      await screen.findByRole('heading', { name: 'Step 2 of 2: Your details' }),
    ).toBeInTheDocument();
  });

  it('checks the email and password before the profile screen, and stays on the first screen if either is wrong', async () => {
    const api = fakeApi({
      ...signedInAs(null),
      ...termsOk,
      'GET /api/v1/invitations/lookup': lookup('operator'),
      'POST /api/v1/invitations/check-password': json(
        {
          error: {
            code: 'WEAK_PASSWORD',
            message: 'This password has appeared in a known data breach.',
            fields: { password: 'This password has appeared in a known data breach.' },
          },
        },
        400,
      ),
    });
    renderApp('/accept-invitation?token=abc');
    // The typed email must be the invited address.
    await userEvent.type(await screen.findByLabelText('Email'), 'someone.else@example.org');
    await userEvent.click(termsBox());
    await userEvent.type(screen.getByLabelText('Password'), 'a-good-long-password');
    await userEvent.type(screen.getByLabelText('Confirm password'), 'a-good-long-password');
    await userEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(
      await screen.findByText('This isn’t the address your invitation was sent to.'),
    ).toBeInTheDocument();
    expect(api.mock.calls.some(([url]) => String(url).includes('check-password'))).toBe(false);
    await userEvent.clear(screen.getByLabelText('Email'));
    await userEvent.type(screen.getByLabelText('Email'), ' New@Example.org ');
    await userEvent.clear(screen.getByLabelText('Password'));
    await userEvent.clear(screen.getByLabelText('Confirm password'));
    await userEvent.type(screen.getByLabelText('Password'), 'a-good-long-password');
    await userEvent.type(screen.getByLabelText('Confirm password'), 'a-different-password');
    await userEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(await screen.findByText('The passwords don’t match.')).toBeInTheDocument();
    await userEvent.clear(screen.getByLabelText('Confirm password'));
    await userEvent.type(screen.getByLabelText('Confirm password'), 'a-good-long-password');
    await userEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(await screen.findByText(/known data breach/)).toBeInTheDocument();
    expect(screen.queryByLabelText('Full name')).not.toBeInTheDocument();
  });

  it('FR-3.7 FR-7.3 asks operators for callsign, phone, contact sharing (off by default) and a required T-shirt size', async () => {
    fakeApi({
      ...signedInAs(null),
      ...termsOk,
      'GET /api/v1/invitations/lookup': lookup('operator'),
      ...passwordOk,
    });
    const { container } = renderApp('/accept-invitation?token=abc');
    await choosePassword();

    expect(screen.getByRole('heading', { name: 'Step 2 of 2: Your details' })).toHaveFocus();
    expect(screen.getByLabelText('Callsign')).toBeInTheDocument();
    expect(screen.getByLabelText('Mobile phone')).toBeInTheDocument();
    expect(
      screen.getByRole('switch', { name: 'Share my phone and email with my event team' }),
    ).toHaveAttribute('aria-checked', 'false');
    expect(screen.queryByLabelText('Password')).not.toBeInTheDocument();
    await expectNoAxeViolations(container);

    await userEvent.type(screen.getByLabelText('Full name'), 'Parker Operator');
    await userEvent.type(screen.getByLabelText('Callsign'), 'n2opa');
    await userEvent.type(screen.getByLabelText('Mobile phone'), '(555) 010-0101');
    await userEvent.click(screen.getByRole('button', { name: 'Create account' }));
    expect(await screen.findByText('Choose your T-shirt size.')).toBeInTheDocument();
  });

  it('does not ask Event Organizers for operator details', async () => {
    fakeApi({
      ...signedInAs(null),
      ...termsOk,
      'GET /api/v1/invitations/lookup': lookup('organizer'),
      ...passwordOk,
    });
    renderApp('/accept-invitation?token=abc');

    expect(await screen.findByText(/Ridgeline 100K/)).toBeInTheDocument();
    await choosePassword();
    expect(screen.getByLabelText('Full name')).toBeInTheDocument();
    expect(screen.queryByLabelText('Callsign')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('T-shirt size')).not.toBeInTheDocument();
  });

  it('sends the password and the details together, and goes back if the password is refused', async () => {
    let refuse = true;
    const api = fakeApi({
      ...signedInAs(null),
      ...termsOk,
      'GET /api/v1/invitations/lookup': lookup('operator'),
      ...passwordOk,
      'POST /api/v1/invitations/accept': () => {
        if (refuse) {
          refuse = false;
          const message = 'Don’t include your name, email address or callsign in your password.';
          return Response.json(
            { error: { code: 'WEAK_PASSWORD', message, fields: { password: message } } },
            { status: 400 },
          );
        }
        return Response.json({ user: testUser() }, { status: 201 });
      },
    });
    renderApp('/accept-invitation?token=abc');
    await choosePassword('parker-radio-password');

    const fill = async () => {
      await userEvent.type(screen.getByLabelText('Full name'), 'Parker Operator');
      await userEvent.type(screen.getByLabelText('Callsign'), 'n2opa');
      await userEvent.type(screen.getByLabelText('Mobile phone'), '(555) 010-0101');
      await userEvent.selectOptions(screen.getByLabelText('T-shirt size'), 'L');
    };
    await fill();
    await userEvent.click(
      screen.getByRole('switch', { name: 'Share my phone and email with my event team' }),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Create account' }));
    // The password contains the name: back to the first screen to choose another.
    expect(await screen.findByText(/Don’t include your name/)).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'Step 1 of 2: Choose a password' }),
    ).toBeInTheDocument();

    await userEvent.clear(screen.getByLabelText('Password'));
    await choosePassword('a-good-long-password');
    await fill();
    await userEvent.click(screen.getByRole('button', { name: 'Create account' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Mine' })).toBeInTheDocument();
    const call = api.mock.calls.findLast(([url]) => String(url).includes('/accept'));
    expect(JSON.parse(String(call?.[1]?.body))).toEqual({
      token: 'abc',
      password: 'a-good-long-password',
      termsVersion: 3,
      fullName: 'Parker Operator',
      callsign: 'N2OPA',
      mobilePhone: '(555) 010-0101',
      contactSharing: false,
      groupContactSharing: false,
      tshirtSize: 'L',
    });
  });

  it('explains an invalid or expired link', async () => {
    fakeApi({
      ...signedInAs(null),
      ...termsOk,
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
            email: 'admin@hamcomms.test',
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
