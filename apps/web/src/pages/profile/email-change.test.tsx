import type { EmailChangeStatus } from '@hamcomms/shared';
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
  'GET /api/v1/auth/mfa': json({
    enabled: false,
    totp: false,
    securityKeys: [],
    recoveryCodesLeft: 0,
    required: false,
  }),
};

describe('changing your sign-in email (FR-7.5)', () => {
  it('FR-7.5 asks for the new address and password, then shows the change waiting for its link', async () => {
    let status: EmailChangeStatus = { pending: null };
    const sent: unknown[] = [];
    fakeApi({
      ...signedInAs(parker),
      ...profile,
      'GET /api/v1/auth/email-change': () => Response.json(status),
      'POST /api/v1/auth/email-change': (body) => {
        sent.push(body);
        if ((body as { password: string }).password !== 'a-long-radio-phrase')
          return Response.json(
            {
              error: {
                code: 'INVALID_PASSWORD',
                message: 'Your password is incorrect.',
                fields: { password: 'Your password is incorrect.' },
              },
            },
            { status: 400 },
          );
        status = {
          pending: { newEmail: 'new@example.org', expiresAt: '2026-12-15T12:00:00Z' },
        };
        return Response.json(status, { status: 202 });
      },
      'DELETE /api/v1/auth/email-change': () => {
        status = { pending: null };
        return Response.json(status);
      },
    });
    const user = userEvent.setup();
    const { container } = renderApp('/profile/security');

    const section = await screen.findByRole('region', { name: 'Sign-in email' });
    await user.click(await screen.findByRole('button', { name: 'Change email' }));
    await user.type(screen.getByLabelText('New email address'), 'New@Example.org');
    await user.type(screen.getAllByLabelText('Your password')[0]!, 'wrong-password');
    await user.click(screen.getByRole('button', { name: 'Send confirmation link' }));
    expect(await screen.findByText('Your password is incorrect.')).toBeInTheDocument();
    await expectNoAxeViolations(container);

    await user.clear(screen.getAllByLabelText('Your password')[0]!);
    await user.type(screen.getAllByLabelText('Your password')[0]!, 'a-long-radio-phrase');
    await user.click(screen.getByRole('button', { name: 'Send confirmation link' }));
    expect(await screen.findByText(/We sent a link to new@example.org/)).toBeInTheDocument();
    expect(sent.at(-1)).toEqual({ newEmail: 'new@example.org', password: 'a-long-radio-phrase' });

    await user.click(screen.getByRole('button', { name: 'Cancel the change' }));
    expect(await screen.findByRole('button', { name: 'Change email' })).toBeInTheDocument();
    expect(section).toHaveTextContent(`You sign in with ${parker.email}.`);
  });

  it('FR-7.5 the emailed link confirms with a click, then offers to sign in', async () => {
    const sent: unknown[] = [];
    fakeApi({
      ...signedInAs(null),
      'POST /api/v1/auth/email-change/confirm': (body) => {
        sent.push(body);
        return Response.json({ email: 'new@example.org', user: null });
      },
    });
    const user = userEvent.setup();
    const { container } = renderApp('/confirm-email?token=abc123');

    await user.click(await screen.findByRole('button', { name: 'Confirm new email' }));
    expect(await screen.findByText(/You now sign in with new@example.org/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/login');
    expect(sent).toEqual([{ token: 'abc123' }]);
    await expectNoAxeViolations(container);
  });

  it('FR-7.5 an expired link says what to do', async () => {
    fakeApi({
      ...signedInAs(null),
      'POST /api/v1/auth/email-change/confirm': json(
        {
          error: {
            code: 'EMAIL_CHANGE_LINK_INVALID',
            message: 'This link is invalid or has expired. Sign in and ask for the change again.',
          },
        },
        400,
      ),
    });
    const user = userEvent.setup();
    renderApp('/confirm-email?token=old');
    await user.click(await screen.findByRole('button', { name: 'Confirm new email' }));
    expect(await screen.findByText(/invalid or has expired/)).toBeInTheDocument();
  });
});
