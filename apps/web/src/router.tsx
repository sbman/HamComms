import { createBrowserRouter, Navigate, type RouteObject } from 'react-router';
import { LoadingState } from './components/ui/index.ts';
import { AppShell } from './layout/AppShell.tsx';
import { ErrorPage } from './pages/ErrorPage.tsx';
import { MinePage } from './pages/MinePage.tsx';
import { NotFoundPage } from './pages/NotFoundPage.tsx';
import { PlaceholderPage } from './pages/PlaceholderPage.tsx';

// Loaded on demand and only in development, so it never ships to production.
const devRoutes: RouteObject[] = import.meta.env.DEV
  ? [
      {
        path: 'dev/gallery',
        lazy: async () => ({
          Component: (await import('./pages/dev/GalleryPage.tsx')).GalleryPage,
        }),
      },
    ]
  : [];

export const routes: RouteObject[] = [
  {
    element: <AppShell />,
    errorElement: <ErrorPage />,
    // Shown while a lazily loaded page (e.g. the dev gallery) loads on first visit.
    hydrateFallbackElement: <LoadingState />,
    children: [
      { index: true, element: <Navigate to="/mine" replace /> },
      { path: 'mine', element: <MinePage /> },
      {
        path: 'races',
        element: (
          <PlaceholderPage
            title="Races"
            phase={5}
            description="Race details, stations and documentation."
          />
        ),
      },
      {
        path: 'calendar',
        element: (
          <PlaceholderPage
            title="Calendar"
            phase={6}
            description="The race calendar and requests to work."
          />
        ),
      },
      {
        path: 'profile',
        element: (
          <PlaceholderPage
            title="Profile"
            phase={4}
            description="Your contact details, gear and preferences."
          />
        ),
      },
      ...devRoutes,
      { path: '*', element: <NotFoundPage /> },
    ],
  },
];

export const createRouter = () => createBrowserRouter(routes);
