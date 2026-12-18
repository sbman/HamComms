import type { ReactNode } from 'react';
import { Link, Outlet } from 'react-router';
import { DevTools } from '../dev/DevTools.tsx';
import { useBranding } from '../lib/admin.ts';
import { useSession } from '../lib/auth.ts';
import { Brand } from './Brand.tsx';
import { ThemeSwitch } from './ThemeSwitch.tsx';

/** About (FR-20.6) and the published policies (FR-21.1), on every public page. */
export function PolicyLinks() {
  return (
    <nav aria-label="About and policies" className="flex flex-wrap gap-4 text-sm">
      <Link to="/about" className="focus-ring text-accent-text underline">
        About
      </Link>
      <Link to="/terms" className="focus-ring text-accent-text underline">
        Terms of use
      </Link>
      <Link to="/privacy" className="focus-ring text-accent-text underline">
        Privacy policy
      </Link>
      <SourceLink />
    </nav>
  );
}

/** AGPL-3.0 §13: the source code of the running version, from every page. */
export function SourceLink({ className = 'focus-ring text-accent-text underline' }) {
  const branding = useBranding();
  if (!branding.data?.sourceUrl) return null;
  return (
    <a
      href={branding.data.sourceUrl}
      target="_blank"
      rel="noopener noreferrer"
      className={className}
    >
      Source code <span className="sr-only">(opens in a new tab)</span>
    </a>
  );
}

/** The frame of wide public pages: the landing page and the policies. */
export function PublicFrame({ children }: { children: ReactNode }) {
  const { data: user } = useSession();
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-panel px-4 py-2 lg:px-6">
        <Link to="/" className="focus-ring">
          <Brand />
        </Link>
        <div className="flex items-center gap-3">
          <DevTools />
          <ThemeSwitch />
          {user ? (
            <Link to="/" className="focus-ring text-sm text-accent-text underline">
              Back to HamComms
            </Link>
          ) : (
            <Link to="/login" className="focus-ring text-sm text-accent-text underline">
              Sign in
            </Link>
          )}
        </div>
      </header>
      <main id="main" className="flex flex-1 justify-center px-4 py-10">
        <div className="w-full max-w-6xl">{children}</div>
      </main>
      <footer className="border-t border-line px-4 py-4 lg:px-6">
        <PolicyLinks />
      </footer>
    </div>
  );
}

/** A route element for public pages that use the wide frame. */
export function PublicLayout() {
  return (
    <PublicFrame>
      <Outlet />
    </PublicFrame>
  );
}
