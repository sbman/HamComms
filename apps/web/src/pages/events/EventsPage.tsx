import { Link } from 'react-router';
import { EmptyState, ErrorState, LoadingState } from '../../components/ui/index.ts';
import { useSession } from '../../lib/auth.ts';
import { formatEventDates } from '../../lib/format.ts';
import { useEvents } from '../../lib/events.ts';
import { PageHeader } from '../PageHeader.tsx';
import { EventStatusTag } from './event-parts.tsx';

/** Events the user can see (FR-4.9), soonest first. */
export function EventsPage() {
  const { data: user } = useSession();
  const events = useEvents();

  return (
    <>
      <PageHeader title="Events">
        {user?.kind === 'organizer'
          ? 'The events you are linked to.'
          : 'Event details, stations, documentation and guidelines.'}
      </PageHeader>
      {user?.isAdmin && (
        <p className="mb-6">
          <Link
            to="/events/new"
            className="focus-ring inline-flex h-11 items-center rounded bg-accent px-5 font-display text-sm font-bold tracking-[0.1em] text-on-accent uppercase"
          >
            New event
          </Link>
        </p>
      )}
      {events.isPending ? (
        <LoadingState />
      ) : events.isError ? (
        <ErrorState message="Couldn't load the events." onRetry={() => void events.refetch()} />
      ) : events.data.length === 0 ? (
        <EmptyState title="No events yet">
          {user?.isAdmin ? 'Create the first event to get started.' : 'Events will appear here.'}
        </EmptyState>
      ) : (
        <ul aria-label="Events" className="grid max-w-5xl gap-3 lg:grid-cols-2">
          {events.data.map((event) => (
            <li key={event.id} className="lcd flex flex-col gap-2 p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <Link
                  to={`/events/${event.id}`}
                  className="focus-ring font-display text-xl font-bold tracking-[0.04em] text-accent-text uppercase underline-offset-4 hover:underline"
                >
                  {event.name}
                </Link>
                <EventStatusTag status={event.status} />
              </div>
              <p className="font-readout text-text">
                {formatEventDates(event.startDate, event.endDate)}
              </p>
              {event.venue && <p className="text-text-soft">{event.venue}</p>}
              <p className="label-caps">
                {event.stationCount} {event.stationCount === 1 ? 'station' : 'stations'} ·{' '}
                {event.slotCount} {event.slotCount === 1 ? 'slot' : 'slots'}
                {event.myRoles.includes('coordinator') && ' · You coordinate'}
              </p>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
