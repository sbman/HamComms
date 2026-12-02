import { Led } from './Led.tsx';

export interface RotaryOption<T extends string> {
  value: T;
  label: string;
}

interface RotarySwitchProps<T extends string> {
  label: string;
  options: RotaryOption<T>[];
  value: T;
  onChange: (value: T) => void;
}

/**
 * A knurled band-switch knob beside a list of options (Style Guide §6.3).
 * The knob is decorative; the options are real toggle buttons. Up to five
 * positions, 45° apart, centered on the middle option.
 */
export function RotarySwitch<T extends string>({
  label,
  options,
  value,
  onChange,
}: RotarySwitchProps<T>) {
  const index = Math.max(
    0,
    options.findIndex((o) => o.value === value),
  );
  const angle = (index - (options.length - 1) / 2) * 45;

  return (
    <div className="flex items-center gap-5">
      <div aria-hidden="true" className="knurl knob-shadow relative size-26 shrink-0 rounded-full">
        <div
          className="absolute inset-3.5 rounded-full border border-key-border bg-key transition-transform duration-120"
          style={{ transform: `rotate(${angle}deg)` }}
        >
          <span className="absolute top-1 left-1/2 h-[22px] w-1.5 -translate-x-1/2 rounded-full bg-accent-fill" />
        </div>
      </div>
      <div role="group" aria-label={label} className="flex flex-col gap-1.5">
        {options.map((option) => {
          const on = option.value === value;
          return (
            <button
              key={option.value}
              type="button"
              aria-pressed={on}
              onClick={() => onChange(option.value)}
              className={`focus-ring flex h-11 min-w-32 items-center gap-2.5 rounded border px-3 font-display text-[13px] font-semibold tracking-[0.1em] uppercase ${
                on
                  ? 'border-accent-fill bg-lcd text-accent-text'
                  : 'border-key-border bg-key text-text'
              }`}
            >
              <Led on={on} />
              {option.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
