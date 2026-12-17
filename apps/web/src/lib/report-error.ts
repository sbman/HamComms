import type { ClientError } from '@hamcomms/shared';
import { api } from './api.ts';

/** At most this many reports per page load, so a loop can't flood the server. */
const MAX_REPORTS = 5;
let sent = 0;

/**
 * Sends an unexpected error to the server for error tracking (TR-11.13). Only
 * in production builds; in development the console shows it. Never throws.
 */
export function reportError(error: unknown, enabled: boolean = import.meta.env.PROD): void {
  if (!enabled || sent >= MAX_REPORTS) return;
  sent += 1;
  const e = error instanceof Error ? error : new Error(String(error));
  const report: ClientError = {
    name: e.name.slice(0, 100) || 'Error',
    message: (e.message || 'Unknown error').slice(0, 1000),
    ...(e.stack ? { stack: e.stack.slice(0, 8000) } : {}),
    path: window.location.pathname.slice(0, 500),
  };
  void api('/api/v1/client-errors', { method: 'POST', body: report }).catch(() => {});
}

/** Reports errors nothing else caught. */
export function installErrorReporting(): void {
  window.addEventListener('error', (event) => reportError(event.error ?? event.message));
  window.addEventListener('unhandledrejection', (event) => reportError(event.reason));
}

/** For tests. */
export function resetErrorReports(): void {
  sent = 0;
}
