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

const branding = (donationUrl: string | null) =>
  json({
    organizationName: 'HamComms',
    hasLogo: false,
    donationUrl,
    sourceUrl: 'https://github.com/example/hamcomms',
  });

describe('About HamComms (FR-20.6, FR-20.7)', () => {
  it('FR-20.6 visitors reach About from the public pages and see who makes HamComms', async () => {
    fakeApi({
      ...signedInAs(null),
      'GET /api/v1/branding': branding(null),
      'GET /api/v1/public/events': json({ events: [] }),
    });
    const user = userEvent.setup();
    const { container } = renderApp('/');
    const footer = await screen.findByRole('navigation', { name: 'About and policies' });
    await user.click(within(footer).getByRole('link', { name: 'About' }));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'About HamComms' }),
    ).toBeInTheDocument();
    expect(screen.getByText(/HamComms was Jason’s idea/)).toBeInTheDocument();
    expect(screen.getByText('KB3ERS')).toBeInTheDocument();
    expect(screen.getByText('W9ACW')).toBeInTheDocument();
    // AGPL-3.0 §13: the source code and the third-party licences.
    const main = within(screen.getByRole('main'));
    expect(main.getByRole('link', { name: 'Source code (opens in a new tab)' })).toHaveAttribute(
      'href',
      'https://github.com/example/hamcomms',
    );
    expect(main.getByRole('link', { name: 'Third-party licences' })).toHaveAttribute(
      'href',
      '/third-party-licenses.txt',
    );
    // The free services HamComms relies on are thanked.
    expect(screen.getByRole('link', { name: 'callook.info (opens in a new tab)' })).toHaveAttribute(
      'href',
      'https://callook.info',
    );
    // No donation link until an Administrator sets one.
    expect(screen.queryByRole('link', { name: /Donate with PayPal/ })).not.toBeInTheDocument();
    await expectNoAxeViolations(container);
  });

  it('FR-20.7 shows a PayPal donation link, opening PayPal in a new tab, once it is set', async () => {
    fakeApi({
      ...signedInAs(null),
      'GET /api/v1/branding': branding('https://www.paypal.com/donate/?hosted_button_id=EXAMPLE'),
    });
    const { container } = renderApp('/about');
    const donate = await screen.findByRole('link', {
      name: 'Donate with PayPal (opens PayPal in a new tab)',
    });
    expect(donate).toHaveAttribute(
      'href',
      'https://www.paypal.com/donate/?hosted_button_id=EXAMPLE',
    );
    expect(donate).toHaveAttribute('target', '_blank');
    expect(donate).toHaveAttribute('rel', 'noopener noreferrer');
    await expectNoAxeViolations(container);
  });

  it('FR-20.6 members open About from the top bar', async () => {
    fakeApi({
      ...signedInAs(testUser()),
      'GET /api/v1/branding': branding(null),
    });
    const user = userEvent.setup();
    renderApp('/events');
    await user.click(await screen.findByRole('link', { name: 'About' }));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'About HamComms' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to HamComms' })).toBeInTheDocument();
  });
});
