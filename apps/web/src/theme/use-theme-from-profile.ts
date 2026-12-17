import { THEME_PREFERENCES } from '@hamcomms/shared';
import { useEffect, useRef } from 'react';
import { useSession } from '../lib/auth.ts';
import { useTheme } from './theme-context.ts';

/** Applies the signed-in user's saved theme once, when they sign in or switch account. */
export function useThemeFromProfile() {
  const { data: user } = useSession();
  const { setPreference } = useTheme();
  const appliedFor = useRef<string | null>(null);
  useEffect(() => {
    if (user && appliedFor.current !== user.id) {
      appliedFor.current = user.id;
      // Ignore a missing or unknown value rather than clearing the current theme.
      if (THEME_PREFERENCES.includes(user.themePreference)) setPreference(user.themePreference);
    }
  }, [user, setPreference]);
}
