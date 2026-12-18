import type { SessionUser } from '@hamcomms/shared';
import type { ReactNode } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router';
import { ErrorState, LoadingState } from '../components/ui/index.ts';
import { useSession } from '../lib/auth.ts';

/** Sends signed-out visitors to the sign-in page, then back to where they were going (FR-2.1). */
export function RequireAuth() {
  const session = useSession();
  const location = useLocation();

  if (session.isPending) {
    return (
      <div className="p-6">
        <LoadingState />
      </div>
    );
  }
  if (session.isError) {
    return (
      <div className="p-6">
        <ErrorState
          title="Can't reach HamComms"
          message="The server didn't respond. Check your connection and try again."
          onRetry={() => void session.refetch()}
        />
      </div>
    );
  }
  if (!session.data) {
    const next = location.pathname + location.search;
    return <Navigate to={`/login?next=${encodeURIComponent(next)}`} replace />;
  }
  // FR-21.2: a changed version of the terms is accepted before anything else.
  if (session.data.termsNeeded && location.pathname !== '/accept-terms')
    return <Navigate to="/accept-terms" replace />;
  return <Outlet />;
}

/**
 * Shows the page only to users who pass `allow`. The API enforces the same
 * rules; this just avoids showing pages that would fail.
 */
export function RequireRole({
  allow,
  children,
}: {
  allow: (user: SessionUser) => boolean;
  children: ReactNode;
}) {
  const { data: user } = useSession();
  if (!user || !allow(user)) {
    return (
      <ErrorState title="Not available" message="Your role doesn't include access to this page." />
    );
  }
  return children;
}
