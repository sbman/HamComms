import type { ReactNode } from 'react';

interface ReadoutProps {
  value: ReactNode;
  /** Read before the value by screen readers, e.g. "Time cursor". */
  label?: string;
  size?: 'xl' | 'md';
  /** Supporting values shown on the right, usually ReadoutItem elements. */
  children?: ReactNode;
}

/** An LCD panel with a large readout value (Style Guide §6.10). */
export function Readout({ value, label, size = 'xl', children }: ReadoutProps) {
  return (
    <div className="lcd flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2 px-3.5 py-2.5">
      <span
        className={`readout-glow font-readout tracking-[0.06em] text-accent-text ${size === 'xl' ? 'text-[44px] leading-none' : 'text-xl'}`}
      >
        {label && <span className="sr-only">{label}: </span>}
        {value}
      </span>
      {children && <span className="flex gap-5">{children}</span>}
    </div>
  );
}

export function ReadoutItem({ label, value }: { label: string; value: ReactNode }) {
  return (
    <span className="text-right font-readout text-[15px] leading-tight text-label uppercase">
      {label}
      <span className="block text-xl text-text">{value}</span>
    </span>
  );
}
