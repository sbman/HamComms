import { useId } from 'react';

interface LedSwitchProps {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  id?: string;
  disabled?: boolean;
}

/**
 * On/off switch drawn as a lit block sliding inside a display window
 * (Style Guide §6.4). The label says what happens when it is on.
 */
export function LedSwitch({ label, checked, onChange, id, disabled }: LedSwitchProps) {
  const autoId = useId();
  const switchId = id ?? autoId;

  return (
    <div className="flex items-center gap-3.5">
      <button
        id={switchId}
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className="focus-ring flex h-11 shrink-0 items-center rounded disabled:cursor-not-allowed disabled:opacity-50"
      >
        <span
          className={`flex h-8 w-16 rounded border bg-lcd p-[3px] ${checked ? 'justify-end border-accent-fill' : 'justify-start border-line'}`}
        >
          <span
            className={`block h-6 w-[26px] rounded-sm transition-colors duration-120 ${checked ? 'glow-box bg-accent-fill' : 'bg-off'}`}
          />
        </span>
      </button>
      <label htmlFor={switchId} className="text-[15px]">
        {label}
      </label>
    </div>
  );
}
