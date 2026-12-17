import { Link } from 'react-router';
import { EmptyState, ErrorState, LoadingState } from '../../components/ui/index.ts';
import { useSession } from '../../lib/auth.ts';
import { useEvents } from '../../lib/events.ts';
import { PageHeader } from '../PageHeader.tsx';
import { EventCard } from './event-parts.tsx';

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
      {user?.isEventAdmin && (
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
          {user?.isEventAdmin
            ? 'Create the first event to get started.'
            : 'Events will appear here.'}
        </EmptyState>
      ) : (
        <ul aria-label="Events" className="grid max-w-5xl gap-3 lg:grid-cols-2">
          {events.data.map((event) => (
            <EventCard key={event.id} event={event} />
          ))}
        </ul>
      )}
    </>
  );
}
