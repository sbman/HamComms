import { useEffect, useState } from 'react';
import { APP_NAME } from '@raceorg/shared';
import { fetchHealth } from './lib/api.ts';

// Placeholder page for the Phase 0 skeleton; Phase 2 replaces it with the real app shell.
export function App() {
  const [status, setStatus] = useState('checking…');

  useEffect(() => {
    fetchHealth()
      .then((health) => setStatus(health.status))
      .catch(() => setStatus('unreachable'));
  }, []);

  return (
    <main>
      <h1>{APP_NAME}</h1>
      <p>API status: {status}</p>
    </main>
  );
}
