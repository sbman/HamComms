import { createBrowserRouter, Navigate, type RouteObject } from 'react-router';
import { OldAssignmentAddress } from './pages/assignments/OldAssignmentAddress.tsx';
import { LoadingState } from './components/ui/index.ts';
import { AppShell } from './layout/AppShell.tsx';
import { AuthLayout } from './layout/AuthLayout.tsx';
import { HomeRoute } from './layout/HomeRoute.tsx';
import { PublicLayout } from './layout/PublicLayout.tsx';
import { AcceptTermsPage } from './pages/policies/AcceptTermsPage.tsx';
import { ReportPage as ReportToAdminsPage } from './pages/policies/ReportPage.tsx';
import { canSeeHelp, canSeeInvitations, canSeeOperators } from './layout/nav.ts';
import { RequireAuth, RequireRole } from './layout/RequireAuth.tsx';
import { AcceptInvitationPage } from './pages/auth/AcceptInvitationPage.tsx';
import { LoginPage } from './pages/auth/LoginPage.tsx';
import { ConfirmEmailPage } from './pages/auth/ConfirmEmailPage.tsx';
import { ForgotPasswordPage, ResetPasswordPage } from './pages/auth/PasswordResetPages.tsx';
import { ErrorPage } from './pages/ErrorPage.tsx';
import { HomePage } from './pages/HomePage.tsx';
import {
  ConfirmInvitationRequestPage,
  RequestInvitationPage,
} from './pages/join/RequestInvitationPages.tsx';
import { VouchPage } from './pages/join/VouchPage.tsx';
import { ClubConfirmationPage } from './pages/groups/ClubConfirmationPage.tsx';
import { GroupCreatePage } from './pages/groups/GroupNewPages.tsx';
import { GroupPage } from './pages/groups/GroupPage.tsx';
import {
  FindGroupsPage,
  GroupsLayout,
  GroupsStart,
  MyGroupsPage,
} from './pages/groups/GroupsPage.tsx';
import { HomeLayout } from './pages/HomeLayout.tsx';
import { NotFoundPage } from './pages/NotFoundPage.tsx';
import { CalendarPage } from './pages/calendar/CalendarPage.tsx';
import { GearPage } from './pages/profile/GearPage.tsx';
import {
  ProfileDetailsPage,
  ProfileLocationPage,
  ProfileSecurityPage,
} from './pages/profile/ProfileDetailsPage.tsx';
import { EventAdminPage } from './pages/profile/EventAdminPage.tsx';
import { ProfileLayout } from './pages/profile/ProfileLayout.tsx';
import { EventDocumentPage } from './pages/events/EventDocumentPage.tsx';
import { EventInvitationsPage } from './pages/events/EventInvitationsPage.tsx';
import { EventLayout } from './pages/events/EventLayout.tsx';
import { FrequenciesPage } from './pages/events/FrequenciesPage.tsx';
import { CoveragePage } from './pages/events/CoveragePage.tsx';
import { RequestsReviewPage } from './pages/events/RequestsReviewPage.tsx';
import { HistoryPage } from './pages/history/HistoryPage.tsx';
import { EventReportsPage } from './pages/events/EventReportsPage.tsx';
import { EditReportPage, NewReportPage } from './pages/reports/ReportFormPage.tsx';
import { ReportPage } from './pages/reports/ReportPage.tsx';
import { ReportsPage } from './pages/reports/ReportsPage.tsx';
import { SchedulePage } from './pages/events/SchedulePage.tsx';
import { TeamPage } from './pages/events/TeamPage.tsx';
import { MyAssignmentPage } from './pages/assignments/MyAssignmentPage.tsx';
import { EventOverviewPage } from './pages/events/EventOverviewPage.tsx';
import { EventRequestPage } from './pages/events/EventRequestPage.tsx';
import { EventSearchPage } from './pages/events/EventSearchPage.tsx';
import { EventsLayout, EventsStart, MovedTo } from './pages/events/EventsLayout.tsx';
import { MyEventsPage } from './pages/events/MyEventsPage.tsx';
import { AdministrationPage, ManagePage } from './pages/NavSectionsPage.tsx';
import { StationsPage } from './pages/events/StationsPage.tsx';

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
      // `/`: the public landing page for visitors (FR-20.1), Home for members.
      { index: true, element: <HomeRoute /> },
      // The policies (FR-21.1) and About (FR-20.6), readable by anyone, in the wide public frame.
      {
        element: <PublicLayout />,
        children: [
          {
            path: 'terms',
            lazy: async () => {
              const { PolicyPage } = await import('./pages/policies/PolicyPage.tsx');
              return { Component: () => <PolicyPage kind="terms" /> };
            },
          },
          {
            path: 'privacy',
            lazy: async () => {
              const { PolicyPage } = await import('./pages/policies/PolicyPage.tsx');
              return { Component: () => <PolicyPage kind="privacy" /> };
            },
          },
          {
            // FR-20.6: who makes HamComms; FR-20.7: donations.
            path: 'about',
            lazy: async () => {
              const { AboutPage } = await import('./pages/about/AboutPage.tsx');
              return { Component: AboutPage };
            },
          },
        ],
      },
      // Public pages (FR-2.1): sign-in, password reset, accepting an invitation, confirming a new email.
      {
        element: <AuthLayout />,
        children: [
          { path: 'login', element: <LoginPage /> },
          { path: 'forgot-password', element: <ForgotPasswordPage /> },
          { path: 'reset-password', element: <ResetPasswordPage /> },
          { path: 'accept-invitation', element: <AcceptInvitationPage /> },
          { path: 'confirm-email', element: <ConfirmEmailPage /> },
          { path: 'club-confirmation', element: <ClubConfirmationPage /> },
          { path: 'request-invitation', element: <RequestInvitationPage /> },
          { path: 'request-invitation/confirm', element: <ConfirmInvitationRequestPage /> },
        ],
      },
      // Everything else requires sign-in.
      {
        element: <RequireAuth />,
        children: [
          {
            element: <AppShell />,
            children: [
              // FR-22.12: Home's section keys.
              {
                path: 'home',
                element: <HomeLayout />,
                children: [
                  { index: true, element: <HomePage /> },
                  { path: 'history', element: <HistoryPage /> },
                  {
                    path: 'invite',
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
              { path: 'home/assignments/:assignmentId', element: <MyAssignmentPage /> },
              // FR-22.1: the old addresses (bookmarks, links in earlier emails) still work.
              { path: 'mine', element: <Navigate to="/home" replace /> },
              { path: 'mine/history', element: <Navigate to="/home/history" replace /> },
              { path: 'mine/assignments/:assignmentId', element: <OldAssignmentAddress /> },
              { path: 'vouch', element: <VouchPage /> },
              { path: 'accept-terms', element: <AcceptTermsPage /> },
              { path: 'report', element: <ReportToAdminsPage /> },
              { path: 'reports', element: <ReportsPage /> },
              { path: 'reports/:reportId', element: <ReportPage /> },
              { path: 'reports/:reportId/edit', element: <EditReportPage /> },
              // FR-19.5: one Events page with three tabs.
              {
                path: 'events',
                element: <EventsLayout />,
                children: [
                  { index: true, element: <EventsStart /> },
                  { path: 'mine', element: <MyEventsPage /> },
                  { path: 'calendar', element: <CalendarPage /> },
                  { path: 'search', element: <EventSearchPage /> },
                ],
              },
              {
                path: 'events/new',
                lazy: async () => {
                  const { EventCreatePage } = await import('./pages/events/EventCreatePage.tsx');
                  return {
                    Component: () => (
                      <RequireRole allow={(u) => u.isEventAdmin}>
                        <EventCreatePage />
                      </RequireRole>
                    ),
                  };
                },
              },
              {
                path: 'events/:id',
                element: <EventLayout />,
                children: [
                  { index: true, element: <EventOverviewPage /> },
                  { path: 'stations', element: <StationsPage /> },
                  { path: 'frequencies', element: <FrequenciesPage /> },
                  { path: 'documentation', element: <EventDocumentPage kind="documentation" /> },
                  { path: 'guidelines', element: <EventDocumentPage kind="guidelines" /> },
                  { path: 'request', element: <EventRequestPage /> },
                  { path: 'coverage', element: <CoveragePage /> },
                  { path: 'requests', element: <RequestsReviewPage /> },
                  { path: 'invitations', element: <EventInvitationsPage /> },
                  { path: 'team', element: <TeamPage /> },
                  { path: 'schedule', element: <SchedulePage /> },
                  { path: 'reports', element: <EventReportsPage /> },
                  { path: 'reports/new', element: <NewReportPage /> },
                ],
              },
              // The calendar's old address (FR-19.5).
              { path: 'calendar', element: <MovedTo to="/events/calendar" /> },
              // FR-22.11: the profile menu's Manage and Administration pages.
              { path: 'manage', element: <ManagePage /> },
              { path: 'admin', element: <AdministrationPage /> },
              {
                path: 'profile',
                element: <ProfileLayout />,
                children: [
                  { index: true, element: <ProfileDetailsPage /> },
                  { path: 'gear', element: <GearPage /> },
                  { path: 'location', element: <ProfileLocationPage /> },
                  { path: 'security', element: <ProfileSecurityPage /> },
                  { path: 'event-admin', element: <EventAdminPage /> },
                ],
              },
              // FR-17.23: the Groups page's section keys.
              {
                path: 'groups',
                element: <GroupsLayout />,
                children: [
                  { index: true, element: <GroupsStart /> },
                  { path: 'mine', element: <MyGroupsPage /> },
                  { path: 'find', element: <FindGroupsPage /> },
                  {
                    path: 'new',
                    element: (
                      <RequireRole allow={(u) => u.isEventAdmin}>
                        <GroupCreatePage />
                      </RequireRole>
                    ),
                  },
                ],
              },
              // FR-17.16: a club is a group first; the old new-club page opens New Group.
              { path: 'groups/apply-club', element: <Navigate to="/groups/new" replace /> },
              { path: 'groups/:id', element: <GroupPage /> },
              // Administration pages load on demand: most users never open them (TR-2.12).
              {
                path: 'help',
                lazy: async () => {
                  const { UserGuidePage } = await import('./pages/help/UserGuidePage.tsx');
                  return {
                    Component: () => (
                      <RequireRole allow={canSeeHelp}>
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
                      <RequireRole allow={canSeeOperators}>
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
                      <RequireRole allow={canSeeOperators}>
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
                      <RequireRole allow={(u) => u.isAdmin || u.isEventAdmin}>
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
                      <RequireRole allow={(u) => u.isAdmin || u.isEventAdmin}>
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
                path: 'admin/event-types',
                lazy: async () => {
                  const { EventTypesPage } = await import('./pages/admin/EventTypesPage.tsx');
                  return {
                    Component: () => (
                      <RequireRole allow={(u) => u.isAdmin}>
                        <EventTypesPage />
                      </RequireRole>
                    ),
                  };
                },
              },
              {
                path: 'admin/clubs',
                lazy: async () => {
                  const { ClubsPage } = await import('./pages/admin/ClubsPage.tsx');
                  return {
                    Component: () => (
                      <RequireRole allow={(u) => u.isAdmin}>
                        <ClubsPage />
                      </RequireRole>
                    ),
                  };
                },
              },
              {
                path: 'admin/clubs/:id',
                lazy: async () => {
                  const { ClubApplicationPage } =
                    await import('./pages/admin/ClubApplicationPage.tsx');
                  return {
                    Component: () => (
                      <RequireRole allow={(u) => u.isAdmin}>
                        <ClubApplicationPage />
                      </RequireRole>
                    ),
                  };
                },
              },
              {
                path: 'admin/requests',
                lazy: async () => {
                  const { InvitationRequestsPage } =
                    await import('./pages/admin/InvitationRequestsPage.tsx');
                  return {
                    Component: () => (
                      <RequireRole allow={(u) => u.isAdmin}>
                        <InvitationRequestsPage />
                      </RequireRole>
                    ),
                  };
                },
              },
              {
                path: 'admin/privacy',
                lazy: async () => {
                  const { AgreementPage } = await import('./pages/admin/AgreementPage.tsx');
                  return {
                    Component: () => (
                      <RequireRole allow={(u) => u.isAdmin}>
                        <AgreementPage kind="privacy" />
                      </RequireRole>
                    ),
                  };
                },
              },
              {
                path: 'admin/import',
                lazy: async () => {
                  const { ImportPeoplePage } = await import('./pages/admin/ImportPeoplePage.tsx');
                  return {
                    Component: () => (
                      <RequireRole allow={(u) => u.isAdmin}>
                        <ImportPeoplePage />
                      </RequireRole>
                    ),
                  };
                },
              },
              {
                path: 'admin/usage',
                lazy: async () => {
                  const { UsagePage } = await import('./pages/admin/UsagePage.tsx');
                  return {
                    Component: () => (
                      <RequireRole allow={(u) => u.isAdmin}>
                        <UsagePage />
                      </RequireRole>
                    ),
                  };
                },
              },
              {
                path: 'admin/retention',
                lazy: async () => {
                  const { RetentionPage } = await import('./pages/admin/RetentionPage.tsx');
                  return {
                    Component: () => (
                      <RequireRole allow={(u) => u.isAdmin}>
                        <RetentionPage />
                      </RequireRole>
                    ),
                  };
                },
              },
              {
                path: 'admin/member-reports',
                lazy: async () => {
                  const { MemberReportsPage } = await import('./pages/admin/MemberReportsPage.tsx');
                  return {
                    Component: () => (
                      <RequireRole allow={(u) => u.isAdmin}>
                        <MemberReportsPage />
                      </RequireRole>
                    ),
                  };
                },
              },
              {
                path: 'admin/terms',
                lazy: async () => {
                  const { AgreementPage } = await import('./pages/admin/AgreementPage.tsx');
                  return {
                    Component: () => (
                      <RequireRole allow={(u) => u.isAdmin}>
                        <AgreementPage kind="terms" />
                      </RequireRole>
                    ),
                  };
                },
              },
              {
                path: 'admin/agreement',
                lazy: async () => {
                  const { AgreementPage } = await import('./pages/admin/AgreementPage.tsx');
                  return {
                    Component: () => (
                      <RequireRole allow={(u) => u.isAdmin}>
                        <AgreementPage />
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
