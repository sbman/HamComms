import { useEffect } from 'react';
import { isRouteErrorResponse, useRouteError } from 'react-router';
import { Button } from '../components/ui/index.ts';
import { reportError } from '../lib/report-error.ts';

/** Shown when a page crashes or fails to load. Technical details stay in the browser console. */
export function ErrorPage() {
  const error = useRouteError();
  const status = isRouteErrorResponse(error) ? error.status : undefined;
  useEffect(() => {
    console.error(error);
    // A crash, not a page that doesn't exist (TR-11.13).
    if (status === undefined) reportError(error);
  }, [error, status]);

  return (
    <main className="flex min-h-dvh flex-col items-start gap-4 p-6 lg:p-12">
      <p
        aria-hidden="true"
        className="readout-glow font-readout text-[64px] leading-none text-alert"
      >
        {status ?? 'ERR'}
      </p>
      <h1 className="font-display text-[28px] font-bold tracking-[0.04em] text-alert uppercase">
        Something went wrong
      </h1>
      <p className="max-w-prose text-text-soft">
        This page hit an unexpected problem. Reloading often fixes it. If it keeps happening, let an
        Administrator know what you were doing.
      </p>
      <Button onClick={() => window.location.reload()}>Reload</Button>
    </main>
  );
}
