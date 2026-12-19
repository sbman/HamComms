import { useSession } from '../lib/auth.ts';
import { useUpdateProfile } from '../lib/profile.ts';
import { useTheme, type ThemePreference } from '../theme/theme-context.ts';

const OPTIONS: { value: ThemePreference; label: string }[] = [
  { value: 'dark', label: 'Dark' },
  { value: 'light', label: 'Light' },
  { value: 'system', label: 'Auto' },
];

/**
 * Compact Dark / Light / Auto selector (Style Guide §2.5): in the top bar, and
 * on small screens inside the account menu (NFR-1.9).
 */
export function ThemeSwitch({ className = '' }: { className?: string }) {
  const { preference, setPreference } = useTheme();
  const { data: user } = useSession();
  const updateProfile = useUpdateProfile();
  const choose = (value: ThemePreference) => {
    setPreference(value);
    // Signed in: save it to the profile so it follows the user to other devices.
    // Not during a role preview, which is read-only (FR-1.13).
    if (user && !user.preview && user.themePreference !== value)
      updateProfile.mutate({ themePreference: value });
  };
  return (
    <div
      role="group"
      aria-label="Theme"
      className={`flex overflow-hidden rounded border border-accent-text ${className}`}
    >
      {OPTIONS.map((option, i) => {
        const on = preference === option.value;
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={on}
            onClick={() => choose(option.value)}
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
