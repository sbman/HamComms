import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { routes } from './router.tsx';
import { expectNoAxeViolations } from './test/axe.ts';
import { ThemeProvider } from './theme/theme.tsx';

function renderApp(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </ThemeProvider>,
  );
}

describe('app shell', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(Response.json({ status: 'ok', app: 'RaceOrg', database: 'ok' })),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
    document.documentElement.removeAttribute('data-theme');
  });

  it('opens on My assignments and shows the API status', async () => {
    const { container } = renderApp('/');

    expect(
      await screen.findByRole('heading', { level: 1, name: 'My assignments' }),
    ).toBeInTheDocument();
    expect(await screen.findByText('ONLINE')).toBeInTheDocument();
    await expectNoAxeViolations(container);
  });

  it('has a skip link and main navigation', () => {
    renderApp('/mine');

    expect(screen.getByRole('link', { name: 'Skip to main content' })).toHaveAttribute(
      'href',
      '#main',
    );
    expect(screen.getAllByRole('navigation', { name: 'Main' }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole('link', { name: /Races/i }).length).toBeGreaterThan(0);
  });

  it('marks the current section in the navigation', () => {
    renderApp('/calendar');

    for (const link of screen.getAllByRole('link', { name: /Calendar/i })) {
      expect(link).toHaveAttribute('aria-current', 'page');
    }
  });

  it('shows a not-found page for unknown addresses', async () => {
    renderApp('/no/such/page');

    expect(await screen.findByRole('heading', { name: 'No signal' })).toBeInTheDocument();
  });

  it('switches theme and remembers the choice (Style Guide §2.5)', async () => {
    renderApp('/mine');

    await userEvent.click(screen.getByRole('button', { name: 'Light' }));
    expect(document.documentElement).toHaveAttribute('data-theme', 'light');
    expect(localStorage.getItem('raceorg-theme')).toBe('light');

    await userEvent.click(screen.getByRole('button', { name: 'Auto' }));
    expect(document.documentElement).not.toHaveAttribute('data-theme');
    expect(localStorage.getItem('raceorg-theme')).toBeNull();
  });

  it('reports an unreachable API without crashing', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    renderApp('/mine');

    expect(await screen.findByRole('alert')).toHaveTextContent('API unreachable');
  });
});
