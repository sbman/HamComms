import { lazy, Suspense } from 'react';
import { Navigate } from 'react-router';
import { ErrorState, LoadingState } from '../components/ui/index.ts';
import { useSession } from '../lib/auth.ts';
import { PublicFrame } from './PublicLayout.tsx';

// TR-2.15: the landing page is its own chunk; members never load it.
const LandingPage = lazy(async () => ({
  default: (await import('../pages/public/LandingPage.tsx')).LandingPage,
}));

/**
 * The address `/`: Home for members, the public landing page for visitors
 * (FR-20.1).
 */
export function HomeRoute() {
  const session = useSession();
  if (session.isPending)
    return (
      <div className="p-6">
        <LoadingState />
      </div>
    );
  if (session.data) return <Navigate to="/home" replace />;
  return (
    <PublicFrame>
      {session.isError ? (
        <ErrorState
          title="Can't reach HamComms"
          message="The server didn't respond. Check your connection and try again."
          onRetry={() => void session.refetch()}
        />
      ) : (
        <Suspense fallback={<LoadingState />}>
          <LandingPage />
        </Suspense>
      )}
    </PublicFrame>
  );
}
