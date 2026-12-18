import { Outlet } from 'react-router';
import { DevTools } from '../dev/DevTools.tsx';
import { ThemeSwitch } from './ThemeSwitch.tsx';
import { Brand } from './Brand.tsx';
import { PolicyLinks } from './PublicLayout.tsx';

/** Frame for sign-in, password reset and invitation pages: no navigation. */
export function AuthLayout() {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-panel px-4 py-2 lg:px-6">
        <Brand />
        <div className="flex items-center gap-2">
          <DevTools />
          <ThemeSwitch />
        </div>
      </header>
      <main id="main" className="flex flex-1 justify-center px-4 py-10">
        <div className="w-full max-w-md">
          <Outlet />
        </div>
      </main>
      <footer className="border-t border-line px-4 py-4 lg:px-6">
        <PolicyLinks />
      </footer>
    </div>
  );
}
