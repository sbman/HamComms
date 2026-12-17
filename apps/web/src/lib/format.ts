// Dates and times shown in the event's own time zone (TR-2.11, NFR-1.5).

const dateOnly = (iso: string) => new Date(`${iso}T12:00:00Z`);

/** "Mon 14 Jun 2027", or "Mon 14 – Tue 15 Jun 2027" for a multi-day event (FR-4.4). */
export function formatEventDates(startDate: string, endDate: string): string {
  const day = (iso: string) => formatDay(`${iso}T12:00:00Z`, 'UTC');
  const [startYear, endYear] = [startDate.slice(0, 4), endDate.slice(0, 4)];
  if (startDate === endDate) return `${day(startDate)} ${startYear}`;
  if (startYear !== endYear) return `${day(startDate)} ${startYear} – ${day(endDate)} ${endYear}`;
  if (startDate.slice(0, 7) === endDate.slice(0, 7)) {
    // Same month: "Mon 14 – Tue 15 Jun 2027".
    const [weekday, date] = day(startDate).split(' ');
    return `${weekday} ${date} – ${day(endDate)} ${endYear}`;
  }
  return `${day(startDate)} – ${day(endDate)} ${endYear}`;
}

/** "06:30" in the event's time zone. */
export function formatTime(instant: string, timeZone: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone,
  }).format(new Date(instant));
}

/** "Sat 14 Jun" in the event's time zone. */
export function formatDay(instant: string, timeZone: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone,
  }).format(new Date(instant));
}

/** The zone's short name on event day, e.g. "MDT". */
export function timeZoneAbbreviation(timeZone: string, onDate: string): string {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone, timeZoneName: 'short' }).formatToParts(
    dateOnly(onDate),
  );
  return parts.find((p) => p.type === 'timeZoneName')?.value ?? timeZone;
}

/** "Sat 14 Jun 06:00 – 14:00", adding the closing day when it differs. */
export function formatOpenHours(opensAt: string, closesAt: string, timeZone: string): string {
  const openDay = formatDay(opensAt, timeZone);
  const closeDay = formatDay(closesAt, timeZone);
  const close = formatTime(closesAt, timeZone);
  return `${openDay} ${formatTime(opensAt, timeZone)} – ${closeDay === openDay ? close : `${closeDay} ${close}`}`;
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** Every IANA time zone the browser knows, for the event time-zone list. */
export const TIME_ZONES: string[] =
  typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : ['UTC'];
