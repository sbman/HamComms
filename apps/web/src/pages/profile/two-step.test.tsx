import type { MfaStatus } from '@raceorg/shared';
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
      themePreference: 'system',
    },
  }),
  'GET /api/v1/settings': json({ tshirtSizes: ['M'] }),
};

describe('two-step sign-in (FR-2.9)', () => {
  it('FR-2.9 signing in asks for a code when the account uses two-step sign-in', async () => {
    const sent: unknown[] = [];
    fakeApi({
      ...signedInAs(null),
      'POST /api/v1/auth/login': json({ user: null, mfaChallenge: 'challenge-1' }),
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
    await user.type(screen.getByLabelText('Code'), '000000');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByText('That code isn’t right.')).toBeInTheDocument();

    await user.clear(screen.getByLabelText('Code'));
    await user.type(screen.getByLabelText('Code'), '123456');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    await vi.waitFor(() => expect(router.state.location.pathname).toBe('/mine'));
    expect(sent.at(-1)).toEqual({ challenge: 'challenge-1', code: '123456' });
  });

  it('FR-2.9 TR-5.8 sets up an authenticator app and shows the recovery codes once', async () => {
    let status: MfaStatus = { enabled: false, recoveryCodesLeft: 0, required: false };
    fakeApi({
      ...signedInAs(parker),
      ...profile,
      'GET /api/v1/auth/mfa': () => Response.json(status),
      'POST /api/v1/auth/mfa/setup': json({
        secret: 'JBSWY3DPEHPK3PXP',
        otpauthUrl: 'otpauth://totp/RaceOrg:parker?secret=JBSWY3DPEHPK3PXP',
        qr: { size: 29, path: 'M4 4h1v1h-1z' },
      }),
      'POST /api/v1/auth/mfa/enable': () => {
        status = { enabled: true, recoveryCodesLeft: 10, required: false };
        return Response.json({ recoveryCodes: ['abcde-fghjk', 'mnpqr-stuvw'] });
      },
    });
    const user = userEvent.setup();
    const { container } = renderApp('/profile');

    await user.click(await screen.findByRole('button', { name: 'Set up two-step sign-in' }));
    expect(
      await screen.findByRole('img', { name: 'QR code for your authenticator app' }),
    ).toBeInTheDocument();
    expect(screen.getByText('JBSWY3DPEHPK3PXP')).toBeInTheDocument();
    await expectNoAxeViolations(container);
    await user.type(screen.getByLabelText('Code from your app'), '123456');
    await user.click(screen.getByRole('button', { name: 'Turn on' }));

    const list = await screen.findByRole('list', { name: 'Recovery codes' });
    expect(list).toHaveTextContent('abcde-fghjk');
    await user.click(screen.getByRole('button', { name: 'I’ve saved them' }));
    expect(await screen.findByText('Two-step sign-in is on.')).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Recovery codes' })).not.toBeInTheDocument();
    expect(await screen.findByText(/10 recovery codes left/)).toBeInTheDocument();
  });

  it('FR-2.9 an Administrator who must set it up is told, and keeps Operator rights until then', async () => {
    fakeApi({
      ...signedInAs(testUser({ isAdmin: false, mfaSetupNeeded: true })),
      ...profile,
      'GET /api/v1/auth/mfa': json({ enabled: false, recoveryCodesLeft: 0, required: true }),
      'GET /api/v1/assignments/mine': json({ assignments: [] }),
      'GET /api/v1/requests/mine': json({ requests: [] }),
    });
    const user = userEvent.setup();
    renderApp('/mine');
    const banner = await screen.findByRole('region', { name: 'Two-step sign-in needed' });
    expect(screen.queryByRole('link', { name: 'Users' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('link', { name: 'Set it up' }));
    expect(await screen.findByText(/requires it for Administrators/)).toBeInTheDocument();
    expect(banner).toBeInTheDocument();
  });
});
