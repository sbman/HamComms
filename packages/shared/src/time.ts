// Date-time helpers for event-local times (TR-2.11, TR-4.3). Times are stored in
// UTC; people enter and read them in the event's IANA time zone. Built on the
// Intl API, so no time-zone database needs bundling.

/** True when the runtime knows this IANA time zone name, e.g. "America/Denver". */
export function isValidTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone });
    return timeZone.includes('/') || timeZone === 'UTC';
  } catch {
    return false;
  }
}

const partsFormatters = new Map<string, Intl.DateTimeFormat>();
function partsIn(date: Date, timeZone: string) {
  let formatter = partsFormatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    partsFormatters.set(timeZone, formatter);
  }
  const parts = Object.fromEntries(
    formatter.formatToParts(date).map((p) => [p.type, p.value]),
  ) as Record<Intl.DateTimeFormatPartTypes, string>;
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour: Number(parts.hour),
    minute: Number(parts.minute),
    second: Number(parts.second),
  };
}

/** Milliseconds the zone is ahead of UTC at this instant. */
function offsetAt(date: Date, timeZone: string): number {
  const p = partsIn(date, timeZone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return asUtc - Math.floor(date.getTime() / 1000) * 1000;
}

const LOCAL_PATTERN = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;

/** True for a local date-time as a datetime-local input gives it: "2027-06-14T06:30". */
export const isLocalDateTime = (value: string) => LOCAL_PATTERN.test(value);

/**
 * The UTC instant of a wall-clock time in a time zone. A time skipped by a
 * daylight-saving change moves forward; a repeated time takes the first one.
 */
export function zonedToUtc(local: string, timeZone: string): Date {
  const match = LOCAL_PATTERN.exec(local);
  if (!match) throw new Error(`Not a local date-time: ${local}`);
  const [, y, mo, d, h, mi] = match.map(Number) as number[];
  const wall = Date.UTC(y!, mo! - 1, d!, h!, mi!);
  // Guess with the offset at the wall time, then correct with the offset at the result.
  const first = wall - offsetAt(new Date(wall), timeZone);
  const second = wall - offsetAt(new Date(first), timeZone);
  const matches = [first, second].filter((t) => utcToZoned(new Date(t), timeZone) === local);
  // Both match in a repeated hour: take the earlier. Neither matches in a skipped
  // hour: take the later, which lands just after the clocks went forward.
  return new Date(matches.length > 0 ? Math.min(...matches) : Math.max(first, second));
}

/** A UTC instant as a local date-time in a time zone, e.g. for a datetime-local input. */
export function utcToZoned(instant: Date | string, timeZone: string): string {
  const p = partsIn(new Date(instant), timeZone);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${p.year}-${pad(p.month)}-${pad(p.day)}T${pad(p.hour)}:${pad(p.minute)}`;
}
