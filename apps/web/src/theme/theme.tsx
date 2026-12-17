import { useEffect, useState, type ReactNode } from 'react';
import { ThemeContext, type ThemePreference } from './theme-context.ts';

// Keep in sync with the inline script in index.html.
const STORAGE_KEY = 'hamcomms-theme';

function readStoredPreference(): ThemePreference {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored === 'dark' || stored === 'light') return stored;
  } catch {
    // Storage can be unavailable (private mode, blocked site data).
  }
  return 'system';
}

/**
 * Theme follows the operating system by default; the user can override it
 * (Style Guide §2.5). Phase 4 also saves the choice to the user's profile.
 */
export function ThemeProvider({ children }: { children: ReactNode }) {
  const [preference, setPreference] = useState<ThemePreference>(readStoredPreference);

  useEffect(() => {
    const root = document.documentElement;
    if (preference === 'system') root.removeAttribute('data-theme');
    else root.setAttribute('data-theme', preference);
    try {
      if (preference === 'system') localStorage.removeItem(STORAGE_KEY);
      else localStorage.setItem(STORAGE_KEY, preference);
    } catch {
      // Ignore: the theme still applies for this visit.
    }
  }, [preference]);

  return <ThemeContext value={{ preference, setPreference }}>{children}</ThemeContext>;
}
