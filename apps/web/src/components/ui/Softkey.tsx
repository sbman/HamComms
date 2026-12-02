import type { ComponentProps, ReactNode } from 'react';
import { NavLink } from 'react-router';
import { Led } from './Led.tsx';

const KEY_CLASSES =
  'key-face focus-ring flex h-14 min-w-24 flex-col items-start justify-center gap-1 px-3 text-left text-text';

function KeyLabel({ fkey, label, active }: { fkey?: string; label: ReactNode; active: boolean }) {
  return (
    <>
      <span className="flex items-center gap-1.5 font-readout text-[11px] text-label">
        <Led on={active} />
        {/* F-key labels are decorative; no real keyboard shortcuts (Style Guide §6.2). */}
        {fkey && <span aria-hidden="true">{fkey}</span>}
      </span>
      <span className="font-display text-[13px] font-semibold tracking-wider uppercase">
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

/** A row of softkeys, styled like the key strip under a radio's display. */
export function SoftkeyBar({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div
      role="group"
      aria-label={label}
      className="grid auto-cols-fr grid-flow-col gap-2 overflow-x-auto bg-bezel p-3"
    >
      {children}
    </div>
  );
}
