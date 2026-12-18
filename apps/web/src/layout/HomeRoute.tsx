import { lazy, Suspense } from 'react';
import { Link, Navigate } from 'react-router';
import { ErrorState, LoadingState } from '../components/ui/index.ts';
import { DevTools } from '../dev/DevTools.tsx';
import { useSession } from '../lib/auth.ts';
import { Brand } from './Brand.tsx';
import { ThemeSwitch } from './ThemeSwitch.tsx';

// TR-2.15: the landing page is its own chunk; members never load it.
const LandingPage = lazy(async () => ({
  default: (await import('../pages/public/LandingPage.tsx')).LandingPage,
}));

/**
 * The address `/`: Mine for members, the public landing page for visitors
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
  if (session.data) return <Navigate to="/mine" replace />;
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-panel px-4 py-2 lg:px-6">
        <Brand />
        <div className="flex items-center gap-3">
          <DevTools />
          <ThemeSwitch />
          <Link to="/login" className="focus-ring text-sm text-accent-text underline">
            Sign in
          </Link>
        </div>
      </header>
      <main id="main" className="flex flex-1 justify-center px-4 py-10">
        <div className="w-full max-w-6xl">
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
        </div>
      </main>
    </div>
  );
}
