import { Link, NavLink, Outlet, useLocation } from 'react-router';
import { Led } from '../components/ui/index.ts';
import { DevTools } from '../dev/DevTools.tsx';
import { useSession } from '../lib/auth.ts';
import { mainNav, manageSections, phoneNav, sectionHomeFor } from './nav.ts';
import { useThemeFromProfile } from '../theme/use-theme-from-profile.ts';
import { ThemeSwitch } from './ThemeSwitch.tsx';
import { Brand } from './Brand.tsx';
import { PreviewBanner, RoleSetupBanner } from './PreviewBanner.tsx';
import { SourceLink } from './PublicLayout.tsx';
import { AboutLink, HelpLink, ProfileMenu } from './TopBarMenus.tsx';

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
 * bottom navigation bar on phones and tablets (Style Guide §8). The top bar's
 * profile menu has Profile, Manage and Administration (FR-22.11) and Sign out;
 * the side menu also has Administration, and each of their pages links back.
 */
export function AppShell() {
  const { data: user } = useSession();
  const phoneItems = phoneNav(user);
  const { pathname } = useLocation();
  const sectionHome = sectionHomeFor(user, pathname);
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
      <RoleSetupBanner />

      {/* NFR-1.9: under 640 px one row, with the account menu at the right end; the theme
          choice is inside the account menu there. */}
      <header className="flex flex-nowrap items-center justify-between gap-2 border-b border-line bg-panel px-4 py-2 sm:flex-wrap sm:gap-3 lg:px-6 print:hidden">
        <div className="min-w-0">
          <Brand />
        </div>
        <div className="flex shrink-0 items-center gap-2 sm:flex-wrap">
          <DevTools />
          <HelpLink />
          <AboutLink />
          <ThemeSwitch className="hidden sm:flex" />
          <ProfileMenu />
        </div>
      </header>

      <div className="flex flex-1">
        <nav
          aria-label="Main"
          className="hidden w-56 shrink-0 flex-col gap-6 border-r border-line bg-panel p-4 lg:flex print:hidden"
        >
          <ul className="flex flex-col gap-2">
            {mainNav(user).map((item) => (
              <li key={item.to}>
                <SideLink {...item} />
              </li>
            ))}
          </ul>

          {/* FR-22.11: on larger screens, Manage and Administration are in the side menu too. */}
          {(user?.isAdmin || manageSections(user).length > 0) && (
            <ul className="flex flex-col gap-2 border-t border-line pt-4">
              <li>
                {user?.isAdmin ? (
                  <SideLink to="/admin" label="Administration" />
                ) : (
                  <SideLink to="/manage" label="Manage" />
                )}
              </li>
            </ul>
          )}

          <div className="mt-auto flex flex-col gap-2 border-t border-line pt-4 text-sm">
            <NavLink to="/about" className="focus-ring text-accent-text underline">
              About HamComms
            </NavLink>
            <SourceLink />
          </div>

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
          {sectionHome && (
            <p className="mb-2 print:hidden">
              <Link to={sectionHome.to} className="focus-ring text-sm text-accent-text underline">
                ← {sectionHome.label}
              </Link>
            </p>
          )}
          <Outlet />
        </main>
      </div>

      {user && (
        <nav
          aria-label="Main"
          className={`fixed inset-x-0 bottom-0 grid border-t border-line bg-panel lg:hidden print:hidden ${
            phoneItems.length === 4 ? 'grid-cols-4' : 'grid-cols-2'
          }`}
        >
          {phoneItems.map((item) => (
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
