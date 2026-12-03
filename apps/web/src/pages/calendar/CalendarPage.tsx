import type { RaceSummary } from '@raceorg/shared';
import { Link, useSearchParams } from 'react-router';
import {
  Button,
  EmptyState,
  ErrorState,
  LoadingState,
  Softkey,
  SoftkeyBar,
} from '../../components/ui/index.ts';
import { useSession } from '../../lib/auth.ts';
import {
  addMonths,
  firstDayOfWeek,
  isMonth,
  isOnDay,
  monthTitle,
  monthWeeks,
  todayIso,
  weekdayNames,
} from '../../lib/calendar.ts';
import { formatRaceDates } from '../../lib/format.ts';
import { useRaces } from '../../lib/races.ts';
import { PageHeader } from '../PageHeader.tsx';
import { RaceStatusTag } from '../races/race-parts.tsx';
import { RequestStatusTag } from '../requests/request-parts.tsx';

type View = 'month' | 'list' | 'mine';
const VIEWS: { value: View; label: string; fkey: string }[] = [
  { value: 'month', label: 'Month', fkey: 'F1' },
  { value: 'list', label: 'List', fkey: 'F2' },
  { value: 'mine', label: 'Mine', fkey: 'F3' },
];

/** Phones start on the list; the month grid is cramped at that width. */
function defaultView(): View {
  return typeof window.matchMedia === 'function' && window.matchMedia('(min-width: 640px)').matches
    ? 'month'
    : 'list';
}

/** A request that still counts: not withdrawn. */
const activeRequest = (race: RaceSummary) =>
  race.myRequest && race.myRequest.status !== 'withdrawn' ? race.myRequest : null;

/** The race calendar (FR-9.1–9.3): month grid, list, or just your races. */
export function CalendarPage() {
  const { data: user } = useSession();
  const races = useRaces();
  const [params, setParams] = useSearchParams();
  const today = todayIso();
  const view = (
    VIEWS.some((v) => v.value === params.get('view')) ? params.get('view') : defaultView()
  ) as View;
  const monthParam = params.get('month');
  const month = isMonth(monthParam) ? monthParam : today.slice(0, 7);
  const show = (next: { view?: View; month?: string }) =>
    setParams(
      (current) => {
        const p = new URLSearchParams(current);
        if (next.view) p.set('view', next.view);
        if (next.month) p.set('month', next.month);
        return p;
      },
      { replace: true },
    );

  return (
    <>
      <PageHeader title="Calendar">
        {user?.kind === 'organizer'
          ? 'The races you are linked to.'
          : 'Find a race, see its details and request to work it.'}
      </PageHeader>
      <div className="flex flex-col gap-6">
        <SoftkeyBar label="Calendar view">
          {VIEWS.map((v) => (
            <Softkey
              key={v.value}
              fkey={v.fkey}
              label={v.label}
              active={view === v.value}
              onClick={() => show({ view: v.value })}
            />
          ))}
        </SoftkeyBar>
        {races.isPending ? (
          <LoadingState />
        ) : races.isError ? (
          <ErrorState message="Couldn't load the races." onRetry={() => void races.refetch()} />
        ) : view === 'month' ? (
          <MonthView
            races={races.data}
            month={month}
            today={today}
            onMonth={(m) => show({ month: m })}
          />
        ) : view === 'list' ? (
          <ListView races={races.data} today={today} canRequest={user?.kind === 'operator'} />
        ) : (
          <ListView
            races={races.data.filter((r) => activeRequest(r) || r.myRoles.length > 0)}
            today={today}
            canRequest={false}
            emptyText={
              user?.kind === 'organizer'
                ? 'You aren’t linked to any races yet.'
                : 'Races you request to work, or coordinate, appear here.'
            }
          />
        )}
      </div>
    </>
  );
}

function MonthView({
  races,
  month,
  today,
  onMonth,
}: {
  races: RaceSummary[];
  month: string;
  today: string;
  onMonth: (month: string) => void;
}) {
  const firstDay = firstDayOfWeek();
  const weeks = monthWeeks(month, firstDay);
  const names = weekdayNames(firstDay);
  const title = monthTitle(month);
  const inMonth = races.filter(
    (r) => r.startDate.slice(0, 7) <= month && month <= r.endDate.slice(0, 7),
  );

  return (
    <section aria-labelledby="month-heading" className="flex max-w-5xl flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2
          id="month-heading"
          aria-live="polite"
          className="font-display text-2xl font-bold tracking-[0.04em] text-accent-text uppercase"
        >
          {title}
        </h2>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => onMonth(addMonths(month, -1))}>
            <span aria-hidden="true">◀</span> Previous <span className="sr-only">month</span>
          </Button>
          <Button variant="secondary" onClick={() => onMonth(today.slice(0, 7))}>
            This month
          </Button>
          <Button variant="secondary" onClick={() => onMonth(addMonths(month, 1))}>
            Next <span className="sr-only">month</span> <span aria-hidden="true">▶</span>
          </Button>
        </div>
      </div>
      <table className="w-full table-fixed border-collapse">
        <caption className="sr-only">Races in {title}</caption>
        <thead>
          <tr>
            {names.map((n) => (
              <th key={n.long} scope="col" className="label-caps pb-2 text-center font-normal">
                <abbr title={n.long} className="no-underline">
                  {n.short}
                </abbr>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {weeks.map((week) => (
            <tr key={week[0]}>
              {week.map((day) => {
                const onDay = inMonth.filter((r) => isOnDay(r, day));
                const outside = day.slice(0, 7) !== month;
                const isToday = day === today;
                return (
                  <td
                    key={day}
                    aria-current={isToday ? 'date' : undefined}
                    className={`h-20 border border-line p-1 align-top sm:h-24 ${
                      outside ? 'bg-bg text-label' : 'bg-panel'
                    } ${isToday ? 'outline-2 -outline-offset-2 outline-accent-fill' : ''}`}
                  >
                    <div className={`font-readout text-sm ${isToday ? 'text-accent-text' : ''}`}>
                      {Number(day.slice(8))}
                      {isToday && (
                        <>
                          {' '}
                          <span className="sr-only">(today)</span>
                        </>
                      )}
                    </div>
                    <ul className="flex flex-col gap-1">
                      {onDay.map((race) => {
                        const mine = activeRequest(race);
                        return (
                          <li key={race.id}>
                            <Link
                              to={`/races/${race.id}`}
                              className={`focus-ring block rounded-[2px] px-1 text-xs leading-tight break-words hyphens-auto underline-offset-2 hover:underline ${
                                mine
                                  ? 'bg-accent text-on-accent'
                                  : 'border border-accent-text text-accent-text'
                              }`}
                            >
                              {race.name}
                              {mine && (
                                <>
                                  {' '}
                                  <span className="sr-only">
                                    (your request:{' '}
                                    {mine.availability === 'not_available' &&
                                    mine.status === 'pending'
                                      ? 'not available'
                                      : mine.status.replace('_', ' ')}
                                    )
                                  </span>
                                </>
                              )}
                            </Link>
                          </li>
                        );
                      })}
                    </ul>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="text-sm text-text-soft">
        Filled entries are races you have requested to work.
        {inMonth.length === 0 && ' No races this month.'}
      </p>
    </section>
  );
}

function ListView({
  races,
  today,
  canRequest,
  emptyText = 'Races will appear here.',
}: {
  races: RaceSummary[];
  today: string;
  canRequest: boolean;
  emptyText?: string;
}) {
  const upcoming = races
    .filter((r) => r.endDate >= today)
    .sort((a, b) => a.startDate.localeCompare(b.startDate));
  const past = races
    .filter((r) => r.endDate < today)
    .sort((a, b) => b.startDate.localeCompare(a.startDate));

  if (races.length === 0) return <EmptyState title="No races">{emptyText}</EmptyState>;
  return (
    <div className="flex max-w-5xl flex-col gap-6">
      <RaceGroup title="Upcoming" races={upcoming} canRequest={canRequest} />
      {past.length > 0 && <RaceGroup title="Past" races={past} canRequest={false} />}
    </div>
  );
}

function RaceGroup({
  title,
  races,
  canRequest,
}: {
  title: string;
  races: RaceSummary[];
  canRequest: boolean;
}) {
  return (
    <section aria-label={`${title} races`} className="flex flex-col gap-3">
      <h2 className="label-caps">{title}</h2>
      {races.length === 0 ? (
        <p className="text-text-soft">None.</p>
      ) : (
        <ul className="grid gap-3 lg:grid-cols-2">
          {races.map((race) => {
            const mine = activeRequest(race);
            return (
              <li key={race.id} className="lcd flex flex-col gap-2 p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <Link
                    to={`/races/${race.id}`}
                    className="focus-ring font-display text-xl font-bold tracking-[0.04em] text-accent-text uppercase underline-offset-4 hover:underline"
                  >
                    {race.name}
                  </Link>
                  <RaceStatusTag status={race.status} />
                </div>
                <p className="font-readout text-text">
                  {formatRaceDates(race.startDate, race.endDate)}
                </p>
                {race.venue && <p className="text-text-soft">{race.venue}</p>}
                <div className="flex flex-wrap items-center gap-3">
                  {mine ? (
                    <>
                      <span className="label-caps">Your request</span>
                      <RequestStatusTag status={mine.status} availability={mine.availability} />
                    </>
                  ) : (
                    canRequest &&
                    race.status === 'open' && (
                      <Link
                        to={`/races/${race.id}/request`}
                        className="focus-ring inline-flex h-11 items-center rounded bg-accent px-4 font-display text-sm font-bold tracking-[0.1em] text-on-accent uppercase"
                      >
                        Request to work <span className="sr-only">{race.name}</span>
                      </Link>
                    )
                  )}
                  {race.myRoles.includes('coordinator') && (
                    <span className="label-caps">You coordinate</span>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
