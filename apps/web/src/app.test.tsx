import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { expectNoAxeViolations } from './test/axe.ts';
import { fakeApi, json, signedInAs, testUser } from './test/fake-api.ts';
import { renderApp } from './test/render-app.tsx';

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
  document.documentElement.removeAttribute('data-theme');
});

describe('app shell', () => {
  it('FR-2.1 sends signed-out visitors to sign in, remembering where they were going', async () => {
    fakeApi(signedInAs(null));
    const { router } = renderApp('/profile');

    expect(await screen.findByRole('heading', { level: 1, name: 'Sign in' })).toBeInTheDocument();
    expect(router.state.location.search).toBe('?next=%2Fprofile');
  });

  it('FR-22.1 FR-22.9 opens on Home; only Administrators see the system status', async () => {
    fakeApi(signedInAs(testUser()));
    const { container, unmount } = renderApp('/');
    expect(await screen.findByRole('heading', { level: 1, name: 'Home' })).toBeInTheDocument();
    await expectNoAxeViolations(container);
    expect(screen.queryByRole('heading', { name: 'System status' })).not.toBeInTheDocument();
    unmount();

    fakeApi(signedInAs(testUser({ isAdmin: true })));
    renderApp('/');
    expect(await screen.findByText('ONLINE')).toBeInTheDocument();
  });

  it('FR-22.12 Home has keys for Home, My History and Invite People, shown underneath', async () => {
    fakeApi({
      ...signedInAs(testUser({ callsign: 'N0OPR' })),
      'GET /api/v1/history/mine': json({ entries: [] }),
    });
    const { router, container } = renderApp('/home');
    const keys = await screen.findByRole('group', { name: 'Home sections' });
    expect(
      within(keys)
        .getAllByRole('link')
        .map((l) => l.textContent),
    ).toEqual(['F1Home', 'F2My History', 'F3Invite People']);
    // Reports are in the side menu, not on Home.
    expect(within(screen.getByRole('main')).queryByRole('link', { name: /reports/i })).toBeNull();
    await userEvent.click(within(keys).getByRole('link', { name: /My History/ }));
    expect(router.state.location.pathname).toBe('/home/history');
    expect(await screen.findByText(/Events you’ve worked, newest first/)).toBeInTheDocument();
    expect(screen.getAllByRole('heading', { level: 1 }).map((h) => h.textContent)).toEqual([
      'Home',
    ]);
    await expectNoAxeViolations(container);
  });

  it('FR-22.12 Event Organizers have Home without keys', async () => {
    fakeApi(signedInAs(testUser({ kind: 'organizer', callsign: null })));
    renderApp('/home');
    expect(await screen.findByRole('heading', { level: 1, name: 'Home' })).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Home sections' })).toBeNull();
  });

  it('FR-22.1 old /mine addresses open their new places', async () => {
    fakeApi(signedInAs(testUser()));
    const { router } = renderApp('/mine/history');
    await waitFor(() => expect(router.state.location.pathname).toBe('/home/history'));
  });

  it('has a skip link and marks the current section', async () => {
    fakeApi(signedInAs(testUser()));
    const { router } = renderApp('/calendar?view=list');

    expect(await screen.findByRole('link', { name: 'Skip to main content' })).toHaveAttribute(
      'href',
      '#main',
    );
    // FR-19.5: the calendar's old address opens the Events page's Calendar tab.
    await waitFor(() => expect(router.state.location.pathname).toBe('/events/calendar'));
    expect(router.state.location.search).toBe('?view=list');
    await waitFor(() =>
      expect(screen.getByRole('link', { name: /Calendar/ })).toHaveAttribute(
        'aria-current',
        'page',
      ),
    );
    for (const nav of screen.getAllByRole('navigation', { name: 'Main' })) {
      expect(within(nav).getByRole('link', { name: 'Events' })).toHaveAttribute(
        'aria-current',
        'page',
      );
    }
  });

  it('FR-22.10 Home comes first; the phone bar is Home, Events, Groups and Reports', async () => {
    fakeApi(signedInAs(testUser()));
    renderApp('/home');
    const [side, phone] = await screen.findAllByRole('navigation', { name: 'Main' });
    const names = (nav: HTMLElement) =>
      within(nav)
        .getAllByRole('link')
        .map((l) => l.textContent);
    expect(names(side!).slice(0, 5)).toEqual(['Home', 'Events', 'Groups', 'Reports', 'Profile']);
    expect(within(side!).queryByRole('link', { name: 'Calendar' })).not.toBeInTheDocument();
    expect(names(phone!)).toEqual(['Home', 'Events', 'Groups', 'Reports']);
  });

  it('FR-22.10 Event Organizers have Home, Events and Profile in the side menu, Home and Events on the phone bar', async () => {
    fakeApi(signedInAs(testUser({ kind: 'organizer', callsign: null })));
    renderApp('/home');
    const [side, phone] = await screen.findAllByRole('navigation', { name: 'Main' });
    const names = (nav: HTMLElement) =>
      within(nav)
        .getAllByRole('link')
        .map((l) => l.textContent);
    expect(names(side!).slice(0, 4)).toEqual(['Home', 'Events', 'Profile', 'About HamComms']);
    expect(names(phone!)).toEqual(['Home', 'Events']);
  });

  it('FR-22.11 Administrators open Administration from the profile menu, a page of keys', async () => {
    fakeApi(signedInAs(testUser({ isAdmin: true, fullName: 'Avery Admin', callsign: 'N0ADM' })));
    const { router, container } = renderApp('/home');

    const nav = (await screen.findAllByRole('navigation', { name: 'Main' }))[0]!;
    // The side menu has the main items and, for Administrators, Administration.
    expect(within(nav).queryByRole('link', { name: /Users/ })).not.toBeInTheDocument();
    expect(within(nav).getByRole('link', { name: 'Administration' })).toHaveAttribute(
      'href',
      '/admin',
    );
    expect(within(nav).queryByRole('link', { name: 'Manage' })).toBeNull();
    // Who is signed in is in the top bar's profile menu.
    await userEvent.click(await screen.findByRole('button', { name: 'Account menu, N0ADM' }));
    expect(screen.getByRole('banner')).toHaveTextContent('Avery Admin');
    expect(screen.getByRole('banner')).toHaveTextContent('Administrator');
    // Administrators have the shared pages under Administration, so no Manage entry.
    expect(within(screen.getByRole('banner')).queryByRole('link', { name: 'Manage' })).toBeNull();
    await userEvent.click(
      within(screen.getByRole('banner')).getByRole('link', { name: 'Administration' }),
    );
    expect(router.state.location.pathname).toBe('/admin');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Administration' }),
    ).toBeInTheDocument();
    const people = screen.getByRole('region', { name: 'People' });
    expect(within(people).getByRole('link', { name: 'Users' })).toHaveAttribute(
      'href',
      '/admin/users',
    );
    expect(within(people).getByRole('link', { name: 'Invitations' })).toBeInTheDocument();
    const system = screen.getByRole('region', { name: 'System' });
    expect(within(system).getByRole('link', { name: 'User guide' })).toHaveAttribute(
      'href',
      '/help',
    );
    await expectNoAxeViolations(container);

    // Each Administration page links back.
    await userEvent.click(within(people).getByRole('link', { name: 'Users' }));
    await userEvent.click(await screen.findByRole('link', { name: '← Administration' }));
    expect(router.state.location.pathname).toBe('/admin');
  });

  it('FR-22.11 Event Coordinators open Manage with Invitations but not Users; operators have neither', async () => {
    fakeApi(signedInAs(testUser({ coordinatorEventIds: ['event-1'], callsign: 'N0CRD' })));
    const { unmount } = renderApp('/home');
    await userEvent.click(await screen.findByRole('button', { name: 'Account menu, N0CRD' }));
    const banner = screen.getByRole('banner');
    expect(within(banner).queryByRole('link', { name: 'Administration' })).toBeNull();
    await userEvent.click(within(banner).getByRole('link', { name: 'Manage' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Manage' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Invitations' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Users' })).not.toBeInTheDocument();
    unmount();

    fakeApi(signedInAs(testUser({ callsign: 'N0OPR' })));
    const { router } = renderApp('/home');
    await userEvent.click(await screen.findByRole('button', { name: 'Account menu, N0OPR' }));
    const operatorBanner = screen.getByRole('banner');
    expect(within(operatorBanner).queryByRole('link', { name: 'Manage' })).toBeNull();
    expect(within(operatorBanner).queryByRole('link', { name: 'Administration' })).toBeNull();
    // /manage used to be the managed-events list: without Manage pages it opens My Events.
    await router.navigate('/manage');
    await waitFor(() => expect(router.state.location.pathname).toBe('/events/mine'));
  });

  it('does not show administration pages to other roles', async () => {
    fakeApi(signedInAs(testUser()));
    renderApp('/admin/users');

    expect(await screen.findByText('Not available')).toBeInTheDocument();
  });

  it('switches theme and remembers the choice (Style Guide §2.5)', async () => {
    fakeApi(signedInAs(testUser()));
    renderApp('/home');

    await userEvent.click(await screen.findByRole('button', { name: 'Light' }));
    expect(document.documentElement).toHaveAttribute('data-theme', 'light');
    expect(localStorage.getItem('hamcomms-theme')).toBe('light');

    await userEvent.click(screen.getByRole('button', { name: 'Auto' }));
    expect(document.documentElement).not.toHaveAttribute('data-theme');
  });

  it('NFR-1.9 the account menu has the theme keys (shown there on small screens) and saves the choice', async () => {
    const api = fakeApi({
      ...signedInAs(testUser({ callsign: 'N0OPR' })),
      'PATCH /api/v1/profile': json({ profile: {} }),
    });
    const { container } = renderApp('/home');
    await userEvent.click(await screen.findByRole('button', { name: 'Account menu, N0OPR' }));
    const groups = within(screen.getByRole('banner')).getAllByRole('group', { name: 'Theme' });
    // jsdom has no CSS: the top bar's group and the menu's are both present here; the
    // browser shows one or the other by screen width (checked in the browser tests).
    expect(groups).toHaveLength(2);
    const menuTheme = groups[1]!;
    expect(menuTheme.closest('li')).toHaveClass('sm:hidden');
    expect(groups[0]).toHaveClass('hidden', 'sm:flex');
    await userEvent.click(within(menuTheme).getByRole('button', { name: 'Light' }));
    expect(document.documentElement).toHaveAttribute('data-theme', 'light');
    expect(within(menuTheme).getByRole('button', { name: 'Light' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await waitFor(() =>
      expect(
        api.mock.calls.some(
          ([url, init]) => String(url).endsWith('/api/v1/profile') && init?.method === 'PATCH',
        ),
      ).toBe(true),
    );
    await expectNoAxeViolations(container);
  });

  it('shows a not-found page for unknown addresses', async () => {
    fakeApi(signedInAs(null));
    renderApp('/no/such/page');

    expect(await screen.findByRole('heading', { name: 'No signal' })).toBeInTheDocument();
  });

  it('reports an unreachable API without crashing', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    renderApp('/home');

    expect(await screen.findByRole('alert')).toHaveTextContent("Can't reach HamComms");
  });
});
