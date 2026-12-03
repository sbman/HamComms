import type { ComponentProps } from 'react';
import { Led } from './Led.tsx';

interface ToggleChipProps extends Omit<ComponentProps<'button'>, 'onChange'> {
  pressed: boolean;
  onChange: (pressed: boolean) => void;
}

/** A small on/off chip for picking several options, e.g. operating modes. */
export function ToggleChip({
  pressed,
  onChange,
  children,
  className = '',
  ...props
}: ToggleChipProps) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={() => onChange(!pressed)}
      className={`focus-ring inline-flex h-11 items-center gap-2 rounded-full border px-4 font-readout text-sm uppercase ${
        pressed
          ? 'border-accent-fill bg-lcd text-accent-text'
          : 'border-key-border bg-key text-text'
      } ${className}`}
      {...props}
    >
      <Led on={pressed} />
      {children}
    </button>
  );
}
