// Calendar arithmetic on plain dates ("2027-06-14"), done in UTC so daylight-saving
// changes can't shift a day.

const toDate = (iso: string) => new Date(`${iso}T00:00:00Z`);
const toIso = (d: Date) => d.toISOString().slice(0, 10);

/** Today's date where the viewer is, as "YYYY-MM-DD". */
export function todayIso(now = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export function addDays(iso: string, days: number): string {
  const d = toDate(iso);
  d.setUTCDate(d.getUTCDate() + days);
  return toIso(d);
}

/** "2027-06" plus or minus whole months. */
export function addMonths(month: string, months: number): string {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const d = new Date(Date.UTC(y, m - 1 + months, 1));
  return toIso(d).slice(0, 7);
}

export const isMonth = (value: string | null): value is string =>
  !!value && /^\d{4}-(0[1-9]|1[0-2])$/.test(value);

/** "June 2027". */
export function monthTitle(month: string, locale?: string): string {
  return new Intl.DateTimeFormat(locale, {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(toDate(`${month}-01`));
}

/** The first day of the week for the viewer's locale: 0 = Sunday … 6 = Saturday. */
export function firstDayOfWeek(locale?: string): number {
  try {
    const info = new Intl.Locale(locale ?? navigator.language) as Intl.Locale & {
      getWeekInfo?: () => { firstDay: number };
      weekInfo?: { firstDay: number };
    };
    const firstDay = info.getWeekInfo?.().firstDay ?? info.weekInfo?.firstDay;
    return firstDay === undefined ? 0 : firstDay % 7;
  } catch {
    return 0;
  }
}

/** Weekday names starting at `firstDay`, short and long ("Mon", "Monday"). */
export function weekdayNames(firstDay: number, locale?: string) {
  // 2027-06-06 is a Sunday.
  return Array.from({ length: 7 }, (_, i) => {
    const date = toDate(addDays('2027-06-06', (firstDay + i) % 7));
    const name = (weekday: 'short' | 'long') =>
      new Intl.DateTimeFormat(locale, { weekday, timeZone: 'UTC' }).format(date);
    return { short: name('short'), long: name('long') };
  });
}

/** The weeks shown for a month: whole weeks covering it, each as seven dates. */
export function monthWeeks(month: string, firstDay: number): string[][] {
  const first = `${month}-01`;
  const lead = (toDate(first).getUTCDay() - firstDay + 7) % 7;
  let day = addDays(first, -lead);
  const last = addDays(`${addMonths(month, 1)}-01`, -1);
  const weeks: string[][] = [];
  while (day <= last) {
    const week = Array.from({ length: 7 }, (_, i) => addDays(day, i));
    weeks.push(week);
    day = addDays(day, 7);
  }
  return weeks;
}

/** Whether an event (startDate–endDate, inclusive) is on this date. */
export const isOnDay = (event: { startDate: string; endDate: string }, day: string) =>
  event.startDate <= day && day <= event.endDate;
