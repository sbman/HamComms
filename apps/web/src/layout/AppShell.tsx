import { NavLink, Outlet } from 'react-router';
import { Led } from '../components/ui/index.ts';
import { DevTools } from '../dev/DevTools.tsx';
import { useSession } from '../lib/auth.ts';
import { mainNav, phoneNav, roleNavSections } from './nav.ts';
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
 * profile menu has Profile and Sign out; on phones the Manage and
 * Administration links are on the Profile page.
 */
export function AppShell() {
  const { data: user } = useSession();
  const sections = roleNavSections(user);
  const phoneItems = phoneNav(user);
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

      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-panel px-4 py-2 lg:px-6 print:hidden">
        <Brand />
        <div className="flex flex-wrap items-center gap-2">
          <DevTools />
          <HelpLink />
          <AboutLink />
          <ThemeSwitch />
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

          {sections.map((section) => (
            <div key={section.heading}>
              <p className="label-caps mb-2">{section.heading}</p>
              <ul className="flex flex-col gap-2">
                {section.items.map((item) => (
                  <li key={item.to}>
                    <SideLink {...item} />
                  </li>
                ))}
              </ul>
            </div>
          ))}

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
          <Outlet />
        </main>
      </div>

      {user && (
        <nav
          aria-label="Main"
          className={`fixed inset-x-0 bottom-0 grid border-t border-line bg-panel lg:hidden print:hidden ${
            phoneItems.length === 4 ? 'grid-cols-4' : 'grid-cols-3'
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
