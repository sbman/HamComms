import type { MfaStatus } from '@hamcomms/shared';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { expectNoAxeViolations } from '../../test/axe.ts';
import { fakeApi, json, signedInAs, testUser } from '../../test/fake-api.ts';
import { renderApp } from '../../test/render-app.tsx';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const parker = testUser();
const profile = {
  'GET /api/v1/profile': json({
    profile: {
      email: parker.email,
      fullName: parker.fullName,
      callsign: parker.callsign,
      mobilePhone: null,
      secondaryPhone: null,
      mailingAddress: null,
      tshirtSize: null,
      licenseClass: null,
      emergencyContactName: null,
      emergencyContactPhone: null,
      contactSharing: true,
      groupContactSharing: false,
      themePreference: 'system',
      previousCallsigns: [],
      homeLocation: null,
      distanceUnit: null,
      operatorSearchOptIn: false,
    },
  }),
  'GET /api/v1/settings': json({ tshirtSizes: ['M'] }),
  'GET /api/v1/auth/email-change': json({ pending: null }),
};

const off: MfaStatus = {
  enabled: false,
  totp: false,
  securityKeys: [],
  recoveryCodesLeft: 0,
  required: false,
};

/** Stands in for the browser's security-key prompts (WebAuthn). */
const webauthn = vi.hoisted(() => ({
  startRegistration: vi.fn(),
  startAuthentication: vi.fn(),
}));
vi.mock('@simplewebauthn/browser', () => webauthn);

/** jsdom has no WebAuthn; pretend the browser supports it. */
const supportSecurityKeys = () => vi.stubGlobal('PublicKeyCredential', function () {});

describe('two-step sign-in (FR-2.9)', () => {
  it('FR-2.9 signing in asks for a code when the account uses two-step sign-in', async () => {
    const sent: unknown[] = [];
    fakeApi({
      ...signedInAs(null),
      'POST /api/v1/auth/login': json({
        user: null,
        mfaChallenge: 'challenge-1',
        mfaMethods: { totp: true, securityKey: false },
      }),
      'POST /api/v1/auth/login/mfa': (body) => {
        sent.push(body);
        return (body as { code: string }).code === '123456'
          ? Response.json({ user: parker })
          : Response.json(
              {
                error: {
                  code: 'INVALID_MFA_CODE',
                  message: 'That code isn’t right.',
                  fields: { code: 'That code isn’t right.' },
                },
              },
              { status: 401 },
            );
      },
      'GET /api/v1/assignments/mine': json({ assignments: [] }),
      'GET /api/v1/requests/mine': json({ requests: [] }),
    });
    const user = userEvent.setup();
    const { container, router } = renderApp('/login');

    await user.type(await screen.findByLabelText('Email'), parker.email);
    await user.type(screen.getByLabelText('Password'), 'a-long-radio-phrase');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    await screen.findByRole('heading', { name: 'Two-step sign-in' });
    await expectNoAxeViolations(container);
    // No security key on this account, so no key button.
    expect(screen.queryByRole('button', { name: 'Use security key' })).not.toBeInTheDocument();
    const code = screen.getByLabelText('Code from your app, or a recovery code');
    await user.type(code, '000000');
    await user.click(screen.getByRole('button', { name: 'Sign in with code' }));
    expect(await screen.findByText('That code isn’t right.')).toBeInTheDocument();

    await user.clear(code);
    await user.type(code, '123456');
    await user.click(screen.getByRole('button', { name: 'Sign in with code' }));
    await vi.waitFor(() => expect(router.state.location.pathname).toBe('/home'));
    expect(sent.at(-1)).toEqual({ challenge: 'challenge-1', code: '123456' });
  });

  it('FR-2.9 TR-5.8 sets up an authenticator app and shows the recovery codes once', async () => {
    let status: MfaStatus = off;
    let setupBody: unknown;
    fakeApi({
      ...signedInAs(parker),
      ...profile,
      'GET /api/v1/auth/mfa': () => Response.json(status),
      'POST /api/v1/auth/mfa/setup': (body) => {
        setupBody = body;
        return Response.json({
          secret: 'JBSWY3DPEHPK3PXP',
          otpauthUrl: 'otpauth://totp/HamComms:parker?secret=JBSWY3DPEHPK3PXP',
          qr: { size: 29, path: 'M4 4h1v1h-1z' },
        });
      },
      'POST /api/v1/auth/mfa/enable': () => {
        status = { ...off, enabled: true, totp: true, recoveryCodesLeft: 10 };
        return Response.json({ recoveryCodes: ['abcde-fghjk', 'mnpqr-stuvw'] });
      },
    });
    const user = userEvent.setup();
    const { container } = renderApp('/profile/security');

    await user.click(await screen.findByRole('button', { name: 'Set up an authenticator app' }));
    // Adding a way to sign in needs the password.
    await user.type(await screen.findByLabelText('Your password'), 'my-password');
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    expect(
      await screen.findByRole('img', { name: 'QR code for your authenticator app' }),
    ).toBeInTheDocument();
    expect(screen.getByText('JBSWY3DPEHPK3PXP')).toBeInTheDocument();
    expect(setupBody).toEqual({ password: 'my-password' });
    await expectNoAxeViolations(container);
    await user.type(screen.getByLabelText('Code from your app'), '123456');
    await user.click(screen.getByRole('button', { name: 'Turn on' }));

    const list = await screen.findByRole('list', { name: 'Recovery codes' });
    expect(list).toHaveTextContent('abcde-fghjk');
    await user.click(screen.getByRole('button', { name: 'I’ve saved them' }));
    expect(await screen.findByText('Two-step sign-in is on.')).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Recovery codes' })).not.toBeInTheDocument();
    expect(await screen.findByText('10 codes left.')).toBeInTheDocument();
  });

  it('FR-2.9 FR-1.16 an Administrator who must set it up is told, and keeps Operator rights until then', async () => {
    fakeApi({
      ...signedInAs(testUser({ isAdmin: false, mfaSetupNeeded: true })),
      ...profile,
      'GET /api/v1/auth/mfa': json({ ...off, required: true }),
      'GET /api/v1/assignments/mine': json({ assignments: [] }),
      'GET /api/v1/requests/mine': json({ requests: [] }),
    });
    const user = userEvent.setup();
    renderApp('/home');
    const banner = await screen.findByRole('region', { name: 'Two-step sign-in needed' });
    expect(screen.queryByRole('link', { name: 'Users' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('link', { name: 'Set it up' }));
    expect(await screen.findByText(/Event Administrators must use it/)).toBeInTheDocument();
    expect(banner).toBeInTheDocument();
  });

  it('FR-2.9 signs in with a security key, or a code if the key is lost', async () => {
    supportSecurityKeys();
    const sent: unknown[] = [];
    fakeApi({
      ...signedInAs(null),
      'POST /api/v1/auth/login': json({
        user: null,
        mfaChallenge: 'challenge-2',
        mfaMethods: { totp: false, securityKey: true },
      }),
      'POST /api/v1/auth/login/security-key/options': json({ challenge: 'webauthn-challenge' }),
      'POST /api/v1/auth/login/security-key': (body) => {
        sent.push(body);
        return Response.json({ user: parker });
      },
      'GET /api/v1/assignments/mine': json({ assignments: [] }),
      'GET /api/v1/requests/mine': json({ requests: [] }),
    });
    // First the person cancels the browser's prompt; then they touch the key.
    webauthn.startAuthentication
      .mockRejectedValueOnce(Object.assign(new Error('cancelled'), { name: 'NotAllowedError' }))
      .mockResolvedValueOnce({ id: 'key-1', type: 'public-key' });
    const user = userEvent.setup();
    const { container, router } = renderApp('/login');
    await user.type(await screen.findByLabelText('Email'), parker.email);
    await user.type(screen.getByLabelText('Password'), 'a-long-radio-phrase');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    const useKey = await screen.findByRole('button', { name: 'Use security key' });
    expect(screen.getByText(/Use your security key\./)).toBeInTheDocument();
    // Without an authenticator app, only a recovery code goes in the box.
    expect(screen.getByLabelText('Recovery code')).toBeInTheDocument();
    await expectNoAxeViolations(container);

    await user.click(useKey);
    // Cancelling isn't an error worth showing.
    await vi.waitFor(() => expect(webauthn.startAuthentication).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Use security key' }));
    await vi.waitFor(() => expect(router.state.location.pathname).toBe('/home'));
    expect(webauthn.startAuthentication).toHaveBeenLastCalledWith({
      optionsJSON: { challenge: 'webauthn-challenge' },
    });
    expect(sent).toEqual([
      { challenge: 'challenge-2', response: { id: 'key-1', type: 'public-key' } },
    ]);
  });

  it('FR-2.9 adds a security key with a name and the password, then removes it with the password', async () => {
    supportSecurityKeys();
    let status: MfaStatus = off;
    let optionsBody: unknown;
    const removed: unknown[] = [];
    fakeApi({
      ...signedInAs(parker),
      ...profile,
      'GET /api/v1/auth/mfa': () => Response.json(status),
      'POST /api/v1/auth/mfa/security-keys/options': (body) => {
        optionsBody = body;
        return Response.json({ challenge: 'add-challenge' });
      },
      'POST /api/v1/auth/mfa/security-keys': (body) => {
        const { name } = body as { name: string };
        const key = { id: 'k1', name, createdAt: '2026-12-14T12:00:00Z', lastUsedAt: null };
        status = { ...off, enabled: true, securityKeys: [key], recoveryCodesLeft: 10 };
        return Response.json({ key, recoveryCodes: ['abcde-fghjk'] });
      },
      'DELETE /api/v1/auth/mfa/security-keys/k1': (body) => {
        removed.push(body);
        status = off;
        return Response.json({ ok: true });
      },
    });
    webauthn.startRegistration.mockResolvedValueOnce({ id: 'new-key', type: 'public-key' });
    const user = userEvent.setup();
    const { container } = renderApp('/profile/security');

    // A key needs a name first.
    await user.click(await screen.findByRole('button', { name: 'Add security key' }));
    expect(await screen.findByText(/Give the key a name/)).toBeInTheDocument();
    await user.type(screen.getByLabelText('Name for a new key'), 'Blue YubiKey');
    await user.click(screen.getByRole('button', { name: 'Add security key' }));
    expect(await screen.findByText('Enter your password.')).toBeInTheDocument();
    await user.type(screen.getByLabelText('Password to add a key'), 'my-password');
    await user.click(screen.getByRole('button', { name: 'Add security key' }));
    expect(await screen.findByRole('list', { name: 'Recovery codes' })).toHaveTextContent(
      'abcde-fghjk',
    );
    expect(optionsBody).toEqual({ password: 'my-password' });
    await user.click(screen.getByRole('button', { name: 'I’ve saved them' }));
    const keys = await screen.findByRole('list', { name: 'Your security keys' });
    expect(keys).toHaveTextContent('Blue YubiKey');
    expect(keys).toHaveTextContent('not used yet');
    await expectNoAxeViolations(container);

    await user.click(screen.getByRole('button', { name: 'Remove Blue YubiKey' }));
    expect(screen.getByText(/Remove “Blue YubiKey”\?/)).toBeInTheDocument();
    await user.type(screen.getByLabelText('Your password'), 'a-long-radio-phrase');
    await user.click(screen.getByRole('button', { name: 'Remove security key' }));
    expect(await screen.findByText('Security key “Blue YubiKey” removed.')).toBeInTheDocument();
    expect(removed).toEqual([{ password: 'a-long-radio-phrase' }]);
  });

  it('FR-2.9 a browser without security keys says so', async () => {
    fakeApi({
      ...signedInAs(parker),
      ...profile,
      'GET /api/v1/auth/mfa': json(off),
    });
    renderApp('/profile/security');
    expect(await screen.findByText('This browser can’t use security keys.')).toBeInTheDocument();
  });
});
