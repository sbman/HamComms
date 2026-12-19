import type { ComponentProps, ReactNode } from 'react';
import { NavLink } from 'react-router';
import { Led } from './Led.tsx';

// NFR-1.8: a key grows to fit a label that wraps; the grid row stretches every key to the
// tallest one, and the LED line and label sit at the top so wrapped and single-line keys line up.
const KEY_CLASSES =
  'key-face focus-ring flex h-full min-h-14 min-w-24 flex-col items-start justify-start gap-1 px-3 py-2 text-left text-text';

function KeyLabel({ fkey, label, active }: { fkey?: string; label: ReactNode; active: boolean }) {
  return (
    <>
      <span className="flex items-center gap-1.5 font-readout text-[11px] text-label">
        <Led on={active} />
        {/* F-key labels are decorative; no real keyboard shortcuts (Style Guide §6.2). */}
        {fkey && <span aria-hidden="true">{fkey}</span>}
      </span>
      <span className="font-display text-[13px] leading-tight font-semibold tracking-wider break-words uppercase">
        {label}
      </span>
    </>
  );
}

interface SoftkeyProps extends Omit<ComponentProps<'button'>, 'children'> {
  label: ReactNode;
  fkey?: string;
  active?: boolean;
}

/** A hardware-style key that toggles or selects (Style Guide §6.2). */
export function Softkey({ label, fkey, active = false, className = '', ...props }: SoftkeyProps) {
  return (
    <button
      type="button"
      aria-pressed={active}
      className={`${KEY_CLASSES} ${className}`}
      {...props}
    >
      <KeyLabel fkey={fkey} label={label} active={active} />
    </button>
  );
}

interface SoftkeyLinkProps {
  to: string;
  label: ReactNode;
  fkey?: string;
  end?: boolean;
}

/** A softkey that navigates; the current page's key is lit and marked aria-current. */
export function SoftkeyLink({ to, label, fkey, end }: SoftkeyLinkProps) {
  return (
    <NavLink to={to} end={end} className={KEY_CLASSES}>
      {({ isActive }) => <KeyLabel fkey={fkey} label={label} active={isActive} />}
    </NavLink>
  );
}

/**
 * A row of softkeys, styled like the key strip under a radio's display. With
 * `wrap`, the keys wrap onto more rows (two columns on phones) instead of
 * scrolling sideways.
 */
export function SoftkeyBar({
  label,
  wrap = false,
  children,
}: {
  label: string;
  wrap?: boolean;
  children: ReactNode;
}) {
  const layout = wrap
    ? 'grid-cols-2 sm:grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))]'
    : 'auto-cols-fr grid-flow-col overflow-x-auto';
  return (
    <div role="group" aria-label={label} className={`grid gap-2 bg-bezel p-3 ${layout}`}>
      {children}
    </div>
  );
}
