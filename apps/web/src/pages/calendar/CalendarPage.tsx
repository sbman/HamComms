import type { EventSummary } from '@hamcomms/shared';
import { Link, useSearchParams } from 'react-router';
import {
  Button,
  EmptyState,
  ErrorState,
  LoadingState,
  Panel,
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
import { formatEventDates } from '../../lib/format.ts';
import { useEvents } from '../../lib/events.ts';
import { EventStatusControl } from '../events/event-status.tsx';
import { statusRights } from '../events/event-status-rules.ts';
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
const activeRequest = (event: EventSummary) =>
  event.myRequest && event.myRequest.status !== 'withdrawn' ? event.myRequest : null;

/** The Events page's Calendar tab (FR-9.1–9.3, FR-19.5): month grid, list, or just your events. */
export function CalendarPage() {
  const { data: user } = useSession();
  const events = useEvents();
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
        {events.isPending ? (
          <LoadingState />
        ) : events.isError ? (
          <ErrorState message="Couldn't load the events." onRetry={() => void events.refetch()} />
        ) : view === 'month' ? (
          <MonthView
            events={events.data}
            month={month}
            today={today}
            onMonth={(m) => show({ month: m })}
          />
        ) : view === 'list' ? (
          <ListView events={events.data} today={today} canRequest={user?.kind === 'operator'} />
        ) : (
          <ListView
            events={events.data.filter((r) => activeRequest(r) || r.myRoles.length > 0)}
            today={today}
            canRequest={false}
            emptyText={
              user?.kind === 'organizer'
                ? 'You aren’t linked to any events yet.'
                : 'Events you request to work, or coordinate, appear here.'
            }
          />
        )}
      </div>
    </>
  );
}

function MonthView({
  events,
  month,
  today,
  onMonth,
}: {
  events: EventSummary[];
  month: string;
  today: string;
  onMonth: (month: string) => void;
}) {
  const firstDay = firstDayOfWeek();
  const weeks = monthWeeks(month, firstDay);
  const names = weekdayNames(firstDay);
  const title = monthTitle(month);
  const inMonth = events.filter(
    (r) => r.startDate.slice(0, 7) <= month && month <= r.endDate.slice(0, 7),
  );

  return (
    <Panel as="div" className="max-w-5xl">
      <section aria-labelledby="month-heading" className="flex flex-col gap-3">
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
          <caption className="sr-only">Events in {title}</caption>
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
                        {onDay.map((event) => {
                          const mine = activeRequest(event);
                          return (
                            <li key={event.id}>
                              <Link
                                to={`/events/${event.id}`}
                                className={`focus-ring block rounded-[2px] px-1 text-xs leading-tight break-words hyphens-auto underline-offset-2 hover:underline ${
                                  mine
                                    ? 'bg-accent text-on-accent'
                                    : 'border border-accent-text text-accent-text'
                                }`}
                              >
                                {event.name}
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
          Filled entries are events you have requested to work.
          {inMonth.length === 0 && ' No events this month.'}
        </p>
      </section>
    </Panel>
  );
}

function ListView({
  events,
  today,
  canRequest,
  emptyText = 'Events will appear here.',
}: {
  events: EventSummary[];
  today: string;
  canRequest: boolean;
  emptyText?: string;
}) {
  const upcoming = events
    .filter((r) => r.endDate >= today)
    .sort((a, b) => a.startDate.localeCompare(b.startDate));
  const past = events
    .filter((r) => r.endDate < today)
    .sort((a, b) => b.startDate.localeCompare(a.startDate));

  if (events.length === 0) return <EmptyState title="No events">{emptyText}</EmptyState>;
  return (
    <div className="flex max-w-5xl flex-col gap-6">
      <EventGroup title="Upcoming" events={upcoming} canRequest={canRequest} />
      {past.length > 0 && <EventGroup title="Past" events={past} canRequest={false} />}
    </div>
  );
}

function EventGroup({
  title,
  events,
  canRequest,
}: {
  title: string;
  events: EventSummary[];
  canRequest: boolean;
}) {
  return (
    <Panel as="div">
      <section aria-label={`${title} events`} className="flex flex-col gap-3">
        <h2 className="label-caps">{title}</h2>
        {events.length === 0 ? (
          <p className="text-text-soft">None.</p>
        ) : (
          <ul className="grid gap-3 lg:grid-cols-2">
            {events.map((event) => {
              const mine = activeRequest(event);
              return (
                <Panel key={event.id} variant="item" as="li">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <Link
                      to={`/events/${event.id}`}
                      className="focus-ring font-display text-xl font-bold tracking-[0.04em] text-accent-text uppercase underline-offset-4 hover:underline"
                    >
                      {event.name}
                    </Link>
                    <EventStatusControl
                      eventId={event.id}
                      eventName={event.name}
                      status={event.status}
                      {...statusRights(event)}
                    />
                  </div>
                  <p className="font-readout text-text">
                    {formatEventDates(event.startDate, event.endDate)}
                  </p>
                  {event.venue && <p className="text-text-soft">{event.venue}</p>}
                  <div className="flex flex-wrap items-center gap-3">
                    {mine ? (
                      <>
                        <span className="label-caps">Your request</span>
                        <RequestStatusTag status={mine.status} availability={mine.availability} />
                      </>
                    ) : (
                      canRequest &&
                      event.status === 'open' && (
                        <Link
                          to={`/events/${event.id}/request`}
                          className="focus-ring inline-flex h-11 items-center rounded bg-accent px-4 font-display text-sm font-bold tracking-[0.1em] text-on-accent uppercase"
                        >
                          Request to work <span className="sr-only">{event.name}</span>
                        </Link>
                      )
                    )}
                    {event.myRoles.includes('coordinator') && (
                      <span className="label-caps">You coordinate</span>
                    )}
                  </div>
                </Panel>
              );
            })}
          </ul>
        )}
      </section>
    </Panel>
  );
}
