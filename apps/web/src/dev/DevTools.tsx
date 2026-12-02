import { lazy, Suspense } from 'react';

// Loaded only in development builds, so none of it ships to production (TR-12.7).
const DevRoleSwitcher = import.meta.env.DEV ? lazy(() => import('./DevRoleSwitcher.tsx')) : null;

export function DevTools() {
  if (!DevRoleSwitcher) return null;
  return (
    <Suspense fallback={null}>
      <DevRoleSwitcher />
    </Suspense>
  );
}
