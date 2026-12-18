import type { PublicEventSummary } from '@hamcomms/shared';

/** "June 2027" from YYYY-MM, in the visitor's language. */
export function monthLabel(month: string) {
  const [y, m] = month.split('-').map(Number) as [number, number];
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString(undefined, {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

function countryName(code: string | null) {
  if (!code) return null;
  try {
    return new Intl.DisplayNames(undefined, { type: 'region' }).of(code) ?? code;
  } catch {
    return code;
  }
}

/** County, state, country: never the town (FR-20.2). */
export const publicRegion = (s: PublicEventSummary) =>
  [s.county, s.regionName, countryName(s.countryCode)].filter(Boolean).join(', ');
