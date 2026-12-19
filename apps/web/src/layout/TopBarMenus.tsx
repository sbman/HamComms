import { primaryRoleLabel } from '@hamcomms/shared';
import { useEffect, useId, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { AppIcon } from '../components/ui/index.ts';
import { useSession, useSignOut } from '../lib/auth.ts';
import { helpSectionFor } from '../pages/help/help-sections.ts';
import { canSeeHelp, manageSections } from './nav.ts';
import { ThemeSwitch } from './ThemeSwitch.tsx';

const TOP_BAR_KEY =
  'focus-ring flex h-11 items-center gap-2 rounded border border-accent-text px-3 font-display text-xs font-semibold tracking-[0.1em] text-accent-text uppercase';

/**
 * Context-sensitive help (Administrators and Event Administrators): opens the user guide at the
 * section for this page, in a new tab so work in progress isn't lost.
 */
export function HelpLink() {
  const { data: user } = useSession();
  const { pathname } = useLocation();
  if (!user || !canSeeHelp(user) || pathname === '/help') return null;
  return (
    <a
      href={`/help#${helpSectionFor(pathname)}`}
      target="_blank"
      rel="noopener"
      className={TOP_BAR_KEY}
    >
      <span aria-hidden="true">?</span>
      <span className="sr-only sm:not-sr-only">Help</span>{' '}
      <span className="sr-only">(opens in a new tab)</span>
    </a>
  );
}

/**
 * About HamComms (FR-20.6), for every member. On narrow screens only the icon
 * shows; its name stays available to screen readers.
 */
export function AboutLink() {
  const { data: user } = useSession();
  const { pathname } = useLocation();
  if (!user || pathname === '/about') return null;
  return (
    <Link to="/about" className={TOP_BAR_KEY}>
      <AppIcon name="info" size={20} />
      <span className="sr-only sm:not-sr-only">About</span>
    </Link>
  );
}

const MENU_ITEM =
  'focus-ring key-face flex h-11 w-full items-center px-4 font-display text-xs font-semibold tracking-[0.1em] text-text uppercase';

/**
 * Who is signed in, with Profile, Manage and Administration (FR-22.11, for
 * those who have them) and Sign out. A disclosure (a button that
 * shows and hides a panel of ordinary links), so it works the same with
 * keyboard, touch and screen readers. Closes on Escape, on a click outside,
 * and when an item is chosen.
 */
export function ProfileMenu() {
  const { data: user } = useSession();
  const signOut = useSignOut();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const panelId = useId();

  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);

  if (!user) return null;
  const shortName = user.callsign ?? user.fullName;

  return (
    <div ref={root} className="relative">
      <button
        ref={button}
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((was) => !was)}
        className={TOP_BAR_KEY}
      >
        <span className="sr-only">Account menu,</span>{' '}
        <span className="max-w-[9ch] truncate normal-case sm:max-w-[12ch]">{shortName}</span>
        <span aria-hidden="true">{open ? '▴' : '▾'}</span>
      </button>
      {open && (
        <div
          id={panelId}
          className="absolute right-0 z-40 mt-2 max-h-[calc(100dvh-5rem)] w-64 max-w-[calc(100vw-2rem)] overflow-y-auto rounded border border-line bg-panel p-4 shadow-lg"
        >
          {user.callsign && (
            <p className="font-readout text-lg text-accent-text">{user.callsign}</p>
          )}
          <p className="text-text">{user.fullName}</p>
          <p className="text-sm break-all text-text-soft">{user.email}</p>
          <p className="label-caps mt-1">{primaryRoleLabel(user)}</p>
          <ul className="mt-4 flex flex-col gap-2">
            <li>
              <Link to="/profile" onClick={() => setOpen(false)} className={MENU_ITEM}>
                Profile
              </Link>
            </li>
            {manageSections(user).length > 0 && (
              <li>
                <Link to="/manage" onClick={() => setOpen(false)} className={MENU_ITEM}>
                  Manage
                </Link>
              </li>
            )}
            {user.isAdmin && (
              <li>
                <Link to="/admin" onClick={() => setOpen(false)} className={MENU_ITEM}>
                  Administration
                </Link>
              </li>
            )}
            {/* NFR-1.9: on small screens the theme choice is here instead of the top bar. */}
            <li className="sm:hidden">
              <p className="label-caps mb-2">Theme</p>
              <ThemeSwitch className="w-full [&>button]:flex-1" />
            </li>
            <li>
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  signOut.mutate(undefined, { onSuccess: () => void navigate('/login') });
                }}
                className={MENU_ITEM}
              >
                Sign out
              </button>
            </li>
          </ul>
        </div>
      )}
    </div>
  );
}
