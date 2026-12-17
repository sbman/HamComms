import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HELP_TARGETS, helpSectionFor } from '../pages/help/help-sections.ts';
import { GUIDE_SECTIONS } from '../pages/help/guide-content.tsx';
import { expectNoAxeViolations } from '../test/axe.ts';
import { fakeApi, json, signedInAs, testUser } from '../test/fake-api.ts';
import { renderApp } from '../test/render-app.tsx';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const mine = {
  'GET /api/v1/assignments/mine': json({ assignments: [] }),
  'GET /api/v1/requests/mine': json({ requests: [] }),
};

describe('profile menu', () => {
  it('shows who is signed in, with Profile and Sign out; closes on Escape', async () => {
    const signedOut: unknown[] = [];
    fakeApi({
      ...signedInAs(testUser()),
      ...mine,
      'POST /api/v1/auth/logout': () => {
        signedOut.push(true);
        return Response.json({ ok: true });
      },
    });
    const user = userEvent.setup();
    const { container, router } = renderApp('/mine');

    const account = await screen.findByRole('button', { name: 'Account menu, N2OPA' });
    expect(account).toHaveAttribute('aria-expanded', 'false');
    await user.click(account);
    expect(account).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('parker@example.org')).toBeInTheDocument();
    await expectNoAxeViolations(container);

    await user.keyboard('{Escape}');
    expect(account).toHaveAttribute('aria-expanded', 'false');
    expect(account).toHaveFocus();

    await user.click(account);
    await user.click(screen.getByRole('button', { name: 'Sign out' }));
    await vi.waitFor(() => expect(router.state.location.pathname).toBe('/login'));
    expect(signedOut).toEqual([true]);
  });

  it('closes when you click elsewhere, and when you choose Profile', async () => {
    fakeApi({ ...signedInAs(testUser()), ...mine });
    const user = userEvent.setup();
    const { router } = renderApp('/mine');
    const account = await screen.findByRole('button', { name: 'Account menu, N2OPA' });
    await user.click(account);
    await user.click(screen.getByRole('heading', { level: 1 }));
    expect(account).toHaveAttribute('aria-expanded', 'false');

    await user.click(account);
    await user.click(screen.getByRole('banner').querySelector('a[href="/profile"]')!);
    await vi.waitFor(() => expect(router.state.location.pathname).toBe('/profile'));
    expect(account).toHaveAttribute('aria-expanded', 'false');
  });
});

describe('context-sensitive help (Administrators only)', () => {
  it('links to the guide section for the page, in a new tab', async () => {
    fakeApi({
      ...signedInAs(testUser({ isAdmin: true })),
      'GET /api/v1/users': json({ users: [] }),
    });
    renderApp('/admin/users');
    const help = await screen.findByRole('link', { name: 'Help (opens in a new tab)' });
    expect(help).toHaveAttribute('href', '/help#users');
    expect(help).toHaveAttribute('target', '_blank');
  });

  it('is not shown to anyone else, and the guide is not open to them', async () => {
    fakeApi({ ...signedInAs(testUser()), ...mine });
    const { router } = renderApp('/mine');
    await screen.findByRole('button', { name: 'Account menu, N2OPA' });
    expect(screen.queryByRole('link', { name: /^Help/ })).not.toBeInTheDocument();
    await router.navigate('/help');
    expect(await screen.findByText('Not available')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'User guide' })).not.toBeInTheDocument();
  });

  it('maps every page to a section that exists in the guide', () => {
    const ids = new Set(GUIDE_SECTIONS.map((s) => s.id));
    for (const id of HELP_TARGETS) expect(ids, `guide section "${id}"`).toContain(id);
    expect(GUIDE_SECTIONS.length).toBe(ids.size); // no duplicate anchors
    expect(helpSectionFor('/events/abc/coverage')).toBe('coverage');
    expect(helpSectionFor('/events/abc')).toBe('events');
    expect(helpSectionFor('/events/abc/reports/new')).toBe('reports');
    expect(helpSectionFor('/events/new')).toBe('events');
    expect(helpSectionFor('/mine/history')).toBe('history');
    expect(helpSectionFor('/admin/audit')).toBe('audit-log');
    expect(helpSectionFor('/somewhere-else')).toBe('getting-started');
  });
});

describe('user guide page', () => {
  it('opens at the section in the link, with focus on its heading', async () => {
    fakeApi({ ...signedInAs(testUser({ isAdmin: true })) });
    const { container } = renderApp('/help#stations');
    await screen.findByRole('heading', { level: 1, name: 'User guide' });
    const heading = screen.getByRole('heading', { level: 2, name: 'Stations' });
    await vi.waitFor(() => expect(heading).toHaveFocus());
    expect(screen.getByRole('navigation', { name: 'Contents' })).toBeInTheDocument();
    await expectNoAxeViolations(container);
  });
});
