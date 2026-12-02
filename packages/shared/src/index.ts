export * from './auth.ts';

export const APP_NAME = 'RaceOrg';

/** Callsigns are stored and displayed in upper case (FR-7.2). */
export function normalizeCallsign(callsign: string): string {
  return callsign.trim().toUpperCase();
}
