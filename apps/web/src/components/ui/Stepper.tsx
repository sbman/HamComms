import { useId } from 'react';

interface StepperProps {
  label: string;
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  /** Accessible names for the − and + keys, e.g. "Fewer slots". */
  decreaseLabel?: string;
  increaseLabel?: string;
}

/**
 * Minus key, readout, plus key (Style Guide §6.6). The readout is a native
 * number input, so typing, arrow keys and screen readers all work.
 */
export function Stepper({
  label,
  value,
  onChange,
  min = 0,
  max = 99,
  decreaseLabel = `Decrease ${label.toLowerCase()}`,
  increaseLabel = `Increase ${label.toLowerCase()}`,
}: StepperProps) {
  const id = useId();
  const set = (next: number) => onChange(Math.min(max, Math.max(min, next)));
  const keyClasses =
    'key-face focus-ring h-12 w-11 shrink-0 text-xl text-accent-text disabled:cursor-not-allowed disabled:opacity-50';

  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="label-caps">
        {label}
      </label>
      <div className="flex items-stretch gap-1.5">
        <button
          type="button"
          aria-label={decreaseLabel}
          disabled={value <= min}
          onClick={() => set(value - 1)}
          className={keyClasses}
        >
          −
        </button>
        <input
          id={id}
          type="number"
          inputMode="numeric"
          min={min}
          max={max}
          value={value}
          onChange={(event) => {
            const next = Number(event.target.value);
            if (event.target.value !== '' && !Number.isNaN(next)) set(next);
          }}
          className="focus-ring readout-glow h-12 w-21 [appearance:textfield] rounded border border-line bg-lcd text-center font-readout text-[28px] text-accent-text [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
        />
        <button
          type="button"
          aria-label={increaseLabel}
          disabled={value >= max}
          onClick={() => set(value + 1)}
          className={keyClasses}
        >
          +
        </button>
      </div>
    </div>
  );
}
