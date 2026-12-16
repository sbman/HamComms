import { createBrowserRouter, Navigate, type RouteObject } from 'react-router';
import { LoadingState } from './components/ui/index.ts';
import { AppShell } from './layout/AppShell.tsx';
import { AuthLayout } from './layout/AuthLayout.tsx';
import { canSeeInvitations } from './layout/nav.ts';
import { RequireAuth, RequireRole } from './layout/RequireAuth.tsx';
import { AcceptInvitationPage } from './pages/auth/AcceptInvitationPage.tsx';
import { LoginPage } from './pages/auth/LoginPage.tsx';
import { ConfirmEmailPage } from './pages/auth/ConfirmEmailPage.tsx';
import { ForgotPasswordPage, ResetPasswordPage } from './pages/auth/PasswordResetPages.tsx';
import { ErrorPage } from './pages/ErrorPage.tsx';
import { MinePage } from './pages/MinePage.tsx';
import { NotFoundPage } from './pages/NotFoundPage.tsx';
import { CalendarPage } from './pages/calendar/CalendarPage.tsx';
import { GearPage } from './pages/profile/GearPage.tsx';
import { ProfileDetailsPage } from './pages/profile/ProfileDetailsPage.tsx';
import { ProfileLayout } from './pages/profile/ProfileLayout.tsx';
import { RaceDocumentPage } from './pages/races/RaceDocumentPage.tsx';
import { RaceLayout } from './pages/races/RaceLayout.tsx';
import { FrequenciesPage } from './pages/races/FrequenciesPage.tsx';
import { CoveragePage } from './pages/races/CoveragePage.tsx';
import { RequestsReviewPage } from './pages/races/RequestsReviewPage.tsx';
import { HistoryPage } from './pages/history/HistoryPage.tsx';
import { RaceReportsPage } from './pages/races/RaceReportsPage.tsx';
import { EditReportPage, NewReportPage } from './pages/reports/ReportFormPage.tsx';
import { ReportPage } from './pages/reports/ReportPage.tsx';
import { ReportsPage } from './pages/reports/ReportsPage.tsx';
import { SchedulePage } from './pages/races/SchedulePage.tsx';
import { TeamPage } from './pages/races/TeamPage.tsx';
import { MyAssignmentPage } from './pages/assignments/MyAssignmentPage.tsx';
import { RaceOverviewPage } from './pages/races/RaceOverviewPage.tsx';
import { RaceRequestPage } from './pages/races/RaceRequestPage.tsx';
import { RacesPage } from './pages/races/RacesPage.tsx';
import { StationsPage } from './pages/races/StationsPage.tsx';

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
    errorElement: <ErrorPage />,
    // Shown while a lazily loaded page (e.g. the dev gallery) loads on first visit.
    hydrateFallbackElement: <LoadingState />,
    children: [
      // Public pages (FR-2.1): sign-in, password reset, accepting an invitation, confirming a new email.
      {
        element: <AuthLayout />,
        children: [
          { path: 'login', element: <LoginPage /> },
          { path: 'forgot-password', element: <ForgotPasswordPage /> },
          { path: 'reset-password', element: <ResetPasswordPage /> },
          { path: 'accept-invitation', element: <AcceptInvitationPage /> },
          { path: 'confirm-email', element: <ConfirmEmailPage /> },
        ],
      },
      // Everything else requires sign-in.
      {
        element: <RequireAuth />,
        children: [
          {
            element: <AppShell />,
            children: [
              { index: true, element: <Navigate to="/mine" replace /> },
              { path: 'mine', element: <MinePage /> },
              { path: 'mine/assignments/:assignmentId', element: <MyAssignmentPage /> },
              { path: 'mine/history', element: <HistoryPage /> },
              { path: 'reports', element: <ReportsPage /> },
              { path: 'reports/:reportId', element: <ReportPage /> },
              { path: 'reports/:reportId/edit', element: <EditReportPage /> },
              { path: 'races', element: <RacesPage /> },
              {
                path: 'races/new',
                lazy: async () => {
                  const { RaceCreatePage } = await import('./pages/races/RaceCreatePage.tsx');
                  return {
                    Component: () => (
                      <RequireRole allow={(u) => u.isAdmin}>
                        <RaceCreatePage />
                      </RequireRole>
                    ),
                  };
                },
              },
              {
                path: 'races/:id',
                element: <RaceLayout />,
                children: [
                  { index: true, element: <RaceOverviewPage /> },
                  { path: 'stations', element: <StationsPage /> },
                  { path: 'frequencies', element: <FrequenciesPage /> },
                  { path: 'documentation', element: <RaceDocumentPage kind="documentation" /> },
                  { path: 'guidelines', element: <RaceDocumentPage kind="guidelines" /> },
                  { path: 'request', element: <RaceRequestPage /> },
                  { path: 'coverage', element: <CoveragePage /> },
                  { path: 'requests', element: <RequestsReviewPage /> },
                  { path: 'team', element: <TeamPage /> },
                  { path: 'schedule', element: <SchedulePage /> },
                  { path: 'reports', element: <RaceReportsPage /> },
                  { path: 'reports/new', element: <NewReportPage /> },
                ],
              },
              {
                path: 'calendar',
                element: <CalendarPage />,
              },
              {
                path: 'profile',
                element: <ProfileLayout />,
                children: [
                  { index: true, element: <ProfileDetailsPage /> },
                  { path: 'gear', element: <GearPage /> },
                ],
              },
              // Administration pages load on demand: most users never open them (TR-2.12).
              {
                path: 'help',
                lazy: async () => {
                  const { UserGuidePage } = await import('./pages/help/UserGuidePage.tsx');
                  return {
                    Component: () => (
                      <RequireRole allow={(u) => u.isAdmin}>
                        <UserGuidePage />
                      </RequireRole>
                    ),
                  };
                },
              },
              {
                path: 'admin/users',
                lazy: async () => {
                  const { UsersPage } = await import('./pages/admin/UsersPage.tsx');
                  return {
                    Component: () => (
                      <RequireRole allow={(u) => u.isAdmin}>
                        <UsersPage />
                      </RequireRole>
                    ),
                  };
                },
              },
              {
                path: 'admin/operators',
                lazy: async () => {
                  const { OperatorsPage } = await import('./pages/admin/OperatorsPage.tsx');
                  return {
                    Component: () => (
                      <RequireRole allow={(u) => u.isAdmin}>
                        <OperatorsPage />
                      </RequireRole>
                    ),
                  };
                },
              },
              {
                path: 'admin/operators/:id',
                lazy: async () => {
                  const { OperatorDetailPage } =
                    await import('./pages/admin/OperatorDetailPage.tsx');
                  return {
                    Component: () => (
                      <RequireRole allow={(u) => u.isAdmin}>
                        <OperatorDetailPage />
                      </RequireRole>
                    ),
                  };
                },
              },
              {
                path: 'admin/archive',
                lazy: async () => {
                  const { ArchivePage } = await import('./pages/admin/ArchivePage.tsx');
                  return {
                    Component: () => (
                      <RequireRole allow={(u) => u.isAdmin}>
                        <ArchivePage />
                      </RequireRole>
                    ),
                  };
                },
              },
              {
                path: 'admin/audit',
                lazy: async () => {
                  const { AuditPage } = await import('./pages/admin/AuditPage.tsx');
                  return {
                    Component: () => (
                      <RequireRole allow={(u) => u.isAdmin}>
                        <AuditPage />
                      </RequireRole>
                    ),
                  };
                },
              },
              {
                path: 'admin/preview',
                lazy: async () => {
                  const { PreviewPage } = await import('./pages/admin/PreviewPage.tsx');
                  return {
                    Component: () => (
                      // Administrators, and Administrators already in a preview (FR-1.13).
                      <RequireRole allow={(u) => u.isAdmin || u.preview !== undefined}>
                        <PreviewPage />
                      </RequireRole>
                    ),
                  };
                },
              },
              {
                path: 'admin/settings',
                lazy: async () => {
                  const { SettingsPage } = await import('./pages/admin/SettingsPage.tsx');
                  return {
                    Component: () => (
                      <RequireRole allow={(u) => u.isAdmin}>
                        <SettingsPage />
                      </RequireRole>
                    ),
                  };
                },
              },
              {
                path: 'admin/gear-categories',
                lazy: async () => {
                  const { GearCategoriesPage } =
                    await import('./pages/admin/GearCategoriesPage.tsx');
                  return {
                    Component: () => (
                      <RequireRole allow={(u) => u.isAdmin}>
                        <GearCategoriesPage />
                      </RequireRole>
                    ),
                  };
                },
              },
              {
                path: 'admin/invitations',
                lazy: async () => {
                  const { InvitationsPage } = await import('./pages/admin/InvitationsPage.tsx');
                  return {
                    Component: () => (
                      <RequireRole allow={canSeeInvitations}>
                        <InvitationsPage />
                      </RequireRole>
                    ),
                  };
                },
              },
            ],
          },
        ],
      },
      // Development tools and the not-found page work signed in or out.
      { element: <AppShell />, children: [...devRoutes, { path: '*', element: <NotFoundPage /> }] },
    ],
  },
];

export const createRouter = () => createBrowserRouter(routes);
