import { useTheme, type ThemePreference } from '../theme/theme-context.ts';

const OPTIONS: { value: ThemePreference; label: string }[] = [
  { value: 'dark', label: 'Dark' },
  { value: 'light', label: 'Light' },
  { value: 'system', label: 'Auto' },
];

/** Compact Dark / Light / Auto selector for the top bar (Style Guide §2.5). */
export function ThemeSwitch() {
  const { preference, setPreference } = useTheme();
  return (
    <div
      role="group"
      aria-label="Theme"
      className="flex overflow-hidden rounded border border-accent-text"
    >
      {OPTIONS.map((option, i) => {
        const on = preference === option.value;
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={on}
            onClick={() => setPreference(option.value)}
            className={`focus-ring h-11 px-3 font-display text-xs font-semibold tracking-[0.1em] uppercase ${
              i > 0 ? 'border-l border-accent-text' : ''
            } ${on ? 'bg-accent text-on-accent' : 'bg-transparent text-accent-text'}`}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
