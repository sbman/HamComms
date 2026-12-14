import { primaryRoleLabel } from '@raceorg/shared';
import { NavLink, Outlet, useNavigate } from 'react-router';
import { Led } from '../components/ui/index.ts';
import { DevTools } from '../dev/DevTools.tsx';
import { useSession, useSignOut } from '../lib/auth.ts';
import { adminNav, extraNav, MAIN_NAV } from './nav.ts';
import { useThemeFromProfile } from '../theme/use-theme-from-profile.ts';
import { ThemeSwitch } from './ThemeSwitch.tsx';
import { Brand } from './Brand.tsx';
import { MfaSetupBanner, PreviewBanner } from './PreviewBanner.tsx';

function SideLink({ to, label }: { to: string; label: string }) {
  return (
    <NavLink
      to={to}
      className={({ isActive }) =>
        `focus-ring key-face flex h-12 items-center gap-3 px-4 font-display text-sm font-semibold tracking-[0.08em] uppercase ${
          isActive ? 'text-accent-text' : 'text-text'
        }`
      }
    >
      {({ isActive }) => (
        <>
          <Led on={isActive} />
          {label}
        </>
      )}
    </NavLink>
  );
}

/**
 * Page frame: top bar, then side navigation on desktop (1024 px and up) or a
 * bottom navigation bar on phones and tablets (Style Guide §8). On phones the
 * administration links and sign-out are on the Profile page.
 */
export function AppShell() {
  const { data: user } = useSession();
  const signOut = useSignOut();
  const navigate = useNavigate();
  const admin = adminNav(user);
  useThemeFromProfile();

  return (
    <div className="flex min-h-dvh flex-col">
      <a
        href="#main"
        className="focus-ring sr-only z-50 rounded bg-accent px-4 py-3 font-display font-bold text-on-accent focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
      >
        Skip to main content
      </a>

      <PreviewBanner />
      <MfaSetupBanner />

      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-panel px-4 py-2 lg:px-6 print:hidden">
        <Brand />
        <div className="flex items-center gap-2">
          <DevTools />
          <ThemeSwitch />
        </div>
      </header>

      <div className="flex flex-1">
        <nav
          aria-label="Main"
          className="hidden w-56 shrink-0 flex-col gap-6 border-r border-line bg-panel p-4 lg:flex print:hidden"
        >
          <ul className="flex flex-col gap-2">
            {[...MAIN_NAV, ...extraNav(user)].map((item) => (
              <li key={item.to}>
                <SideLink {...item} />
              </li>
            ))}
          </ul>

          {admin.length > 0 && (
            <div>
              <p className="label-caps mb-2">Administration</p>
              <ul className="flex flex-col gap-2">
                {admin.map((item) => (
                  <li key={item.to}>
                    <SideLink {...item} />
                  </li>
                ))}
              </ul>
            </div>
          )}

          {user && (
            <div className="mt-auto border-t border-line pt-4">
              <p className="font-readout text-lg text-accent-text">
                {user.callsign ?? user.fullName}
              </p>
              <p className="text-sm text-text">{user.fullName}</p>
              <p className="label-caps mt-1">{primaryRoleLabel(user)}</p>
              <button
                type="button"
                onClick={() =>
                  signOut.mutate(undefined, { onSuccess: () => void navigate('/login') })
                }
                className="focus-ring mt-3 h-11 w-full rounded border border-line font-display text-xs font-semibold tracking-[0.1em] text-text uppercase"
              >
                Sign out
              </button>
            </div>
          )}

          {import.meta.env.DEV && (
            <div className="border-t border-line pt-4">
              <p className="label-caps mb-2">Development</p>
              <NavLink to="/dev/gallery" className="focus-ring text-sm text-accent-text underline">
                Component gallery
              </NavLink>
            </div>
          )}
        </nav>

        <main
          id="main"
          tabIndex={-1}
          className="min-w-0 flex-1 px-4 py-6 pb-24 outline-none lg:px-8 lg:pb-8 print:p-0"
        >
          <Outlet />
        </main>
      </div>

      {user && (
        <nav
          aria-label="Main"
          className="fixed inset-x-0 bottom-0 grid grid-cols-4 border-t border-line bg-panel lg:hidden print:hidden"
        >
          {MAIN_NAV.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                `focus-ring flex min-h-[62px] items-center justify-center font-display text-[13px] tracking-[0.1em] uppercase ${
                  isActive
                    ? 'font-bold text-accent-text shadow-[inset_0_3px_0_var(--ro-accent-fill)]'
                    : 'font-semibold text-label'
                }`
              }
            >
              {item.label}
            </NavLink>
          ))}
        </nav>
      )}
    </div>
  );
}
