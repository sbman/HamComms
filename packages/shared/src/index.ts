export * from './auth.ts';
export * from './profile.ts';
export * from './events.ts';
export * from './requests.ts';
export * from './time.ts';

export const APP_NAME = 'HamComms';

/** Callsigns are stored and displayed in upper case (FR-7.2). */
export function normalizeCallsign(callsign: string): string {
  return callsign.trim().toUpperCase();
}
export * from './frequencies.ts';
export * from './staffing.ts';
export * from './reports.ts';
export * from './admin.ts';
export * from './preview.ts';
export * from './client-errors.ts';
export * from './roles.ts';
export * from './groups.ts';
export * from './home.ts';
export * from './requests-to-join.ts';
export * from './search.ts';
export * from './usage.ts';
export * from './helpers.ts';
export * from './csv.ts';
