import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { expectNoAxeViolations } from './test/axe.ts';
import { fakeApi, signedInAs, testUser } from './test/fake-api.ts';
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

  it('FR-22.10 Home comes first; the phone bar is Home, Events, Groups and Profile', async () => {
    fakeApi(signedInAs(testUser()));
    renderApp('/home');
    const [side, phone] = await screen.findAllByRole('navigation', { name: 'Main' });
    const names = (nav: HTMLElement) =>
      within(nav)
        .getAllByRole('link')
        .map((l) => l.textContent);
    expect(names(side!).slice(0, 5)).toEqual(['Home', 'Events', 'Groups', 'Reports', 'Profile']);
    expect(within(side!).queryByRole('link', { name: 'Calendar' })).not.toBeInTheDocument();
    expect(names(phone!)).toEqual(['Home', 'Events', 'Groups', 'Profile']);
  });

  it('FR-22.10 Event Organizers have Home, Events and Profile', async () => {
    fakeApi(signedInAs(testUser({ kind: 'organizer', callsign: null })));
    renderApp('/home');
    const [side, phone] = await screen.findAllByRole('navigation', { name: 'Main' });
    const names = (nav: HTMLElement) =>
      within(nav)
        .getAllByRole('link')
        .map((l) => l.textContent);
    expect(names(side!).slice(0, 4)).toEqual(['Home', 'Events', 'Profile', 'About HamComms']);
    expect(names(phone!)).toEqual(['Home', 'Events', 'Profile']);
  });

  it('shows the user, their role, and administration links only to those who may use them', async () => {
    fakeApi(signedInAs(testUser({ isAdmin: true, fullName: 'Avery Admin', callsign: 'N0ADM' })));
    renderApp('/home');

    const nav = (await screen.findAllByRole('navigation', { name: 'Main' }))[0]!;
    // Who is signed in is in the top bar's profile menu.
    await userEvent.click(await screen.findByRole('button', { name: 'Account menu, N0ADM' }));
    expect(screen.getByRole('banner')).toHaveTextContent('Avery Admin');
    expect(screen.getByRole('banner')).toHaveTextContent('Administrator');
    expect(within(nav).getByRole('link', { name: /Help/ })).toBeInTheDocument();
    expect(within(nav).getByRole('link', { name: /Users/ })).toBeInTheDocument();
    expect(within(nav).getByRole('link', { name: /Invitations/ })).toBeInTheDocument();
  });

  it('Event Coordinators see Invitations but not Users; operators see neither', async () => {
    fakeApi(signedInAs(testUser({ coordinatorEventIds: ['event-1'] })));
    const { unmount } = renderApp('/home');
    const nav = (await screen.findAllByRole('navigation', { name: 'Main' }))[0]!;
    expect(within(nav).getByRole('link', { name: /Invitations/ })).toBeInTheDocument();
    expect(within(nav).queryByRole('link', { name: /Users/ })).not.toBeInTheDocument();
    unmount();

    fakeApi(signedInAs(testUser()));
    renderApp('/home');
    const operatorNav = (await screen.findAllByRole('navigation', { name: 'Main' }))[0]!;
    expect(within(operatorNav).queryByText('Administration')).not.toBeInTheDocument();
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
