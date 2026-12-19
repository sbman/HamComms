import type { EventSummary } from '@hamcomms/shared';
import { Link } from 'react-router';
import {
  Button,
  EmptyState,
  ErrorState,
  FormMessage,
  LoadingState,
  Panel,
} from '../../components/ui/index.ts';
import { ApiError } from '../../lib/api.ts';
import { useSession } from '../../lib/auth.ts';
import { useAnswerTransfer, useArchivedEvents, useTransferOffers } from '../../lib/event-admin.ts';
import { todayIso } from '../../lib/calendar.ts';
import { useMyEvents } from '../../lib/events.ts';
import { formatEventDates } from '../../lib/format.ts';
import { EventCard } from './event-parts.tsx';

function EventList({
  label,
  events,
  readOnly = false,
}: {
  label: string;
  events: EventSummary[];
  readOnly?: boolean;
}) {
  return (
    <ul aria-label={label} className="grid max-w-5xl gap-3 lg:grid-cols-2">
      {events.map((event) => (
        <EventCard key={event.id} event={event} statusEditable={!readOnly} />
      ))}
    </ul>
  );
}

/** Events offered to you by another Event Administrator, to accept or decline (FR-4.16). */
function TransferOffers({ canAccept }: { canAccept: boolean }) {
  const offers = useTransferOffers();
  const answer = useAnswerTransfer();
  if (!offers.data || offers.data.length === 0) return null;
  return (
    <Panel heading="Offered to you">
      {answer.isError && (
        <FormMessage tone="error">
          {answer.error instanceof ApiError ? answer.error.message : 'That didn’t work.'}
        </FormMessage>
      )}
      {!canAccept && (
        <FormMessage tone="error">
          To take over an event you need Event Administrator rights: check two-step sign-in and the
          agreement on your{' '}
          <Link to="/profile/event-admin" className="underline">
            Profile
          </Link>
          .
        </FormMessage>
      )}
      <ul aria-label="Events offered to you" className="flex max-w-3xl flex-col gap-3">
        {offers.data.map((offer) => (
          <Panel variant="item" as="li" key={offer.id}>
            <p>
              <span className="font-display text-lg font-bold text-accent-text">
                {offer.event.name}
              </span>{' '}
              <span className="font-readout text-sm text-label">
                {formatEventDates(offer.event.startDate, offer.event.startDate)}
              </span>
            </p>
            <p className="text-text-soft">
              {offer.offeredBy ?? 'Someone'} would like you to take over this event as its Event
              Administrator. If you accept, you run it, and its Event Organizers will see your
              contact details.
            </p>
            <div className="flex flex-wrap gap-3">
              <Button
                disabled={!canAccept || answer.isPending}
                onClick={() => answer.mutate({ eventId: offer.event.id, accept: true })}
              >
                Accept <span className="sr-only">{offer.event.name}</span>
              </Button>
              <Button
                variant="secondary"
                disabled={answer.isPending}
                onClick={() => {
                  if (window.confirm(`Decline ${offer.event.name}?`))
                    answer.mutate({ eventId: offer.event.id, accept: false });
                }}
              >
                Decline <span className="sr-only">{offer.event.name}</span>
              </Button>
            </div>
          </Panel>
        ))}
      </ul>
    </Panel>
  );
}

/**
 * My Events (FR-19.6): the member's upcoming events, each saying what connects
 * them to it, with past events folded away; transfer offers (FR-4.16), New
 * event for Event Administrators, and their archived events (FR-15.4).
 */
export function MyEventsPage() {
  const { data: user } = useSession();
  const events = useMyEvents();
  const archived = useArchivedEvents(user?.isEventAdmin === true);
  if (!user) return null;

  const today = todayIso();
  const list = events.data ?? [];
  const upcoming = list.filter((e) => e.endDate >= today);
  const past = list.filter((e) => e.endDate < today).reverse();
  // Administrators get every archived event from the API; here, only their own.
  const myArchived = (archived.data ?? []).filter((e) => e.myRoles.includes('owner'));

  return (
    <div className="flex flex-col gap-6">
      <p className="max-w-prose text-text-soft">
        {user.kind === 'organizer'
          ? 'The events you are linked to as an Event Organizer.'
          : 'The events you run, coordinate, are assigned to, have asked to work or are invited to.'}
      </p>
      {user.isEventAdmin && (
        <div>
          <Link
            to="/events/new"
            className="focus-ring inline-flex h-11 items-center rounded bg-accent px-5 font-display text-sm font-bold tracking-[0.1em] text-on-accent uppercase"
          >
            New event
          </Link>
        </div>
      )}

      <TransferOffers canAccept={user.isEventAdmin} />

      {events.isPending ? (
        <LoadingState />
      ) : events.isError ? (
        <ErrorState message="Couldn't load your events." onRetry={() => void events.refetch()} />
      ) : (
        <>
          <Panel heading="Upcoming">
            {upcoming.length === 0 ? (
              <EmptyState title="No upcoming events">
                {user.kind === 'organizer' ? (
                  'Events you are linked to will appear here.'
                ) : (
                  <>
                    Find an event to work in{' '}
                    <Link to="/events/search" className="focus-ring text-accent-text underline">
                      Event Search
                    </Link>
                    {user.isEventAdmin ? ', or create one.' : '.'}
                  </>
                )}
              </EmptyState>
            ) : (
              <EventList label="Upcoming events" events={upcoming} />
            )}
          </Panel>
          {past.length > 0 && (
            <Panel as="div">
              <details>
                <summary className="focus-ring label-caps cursor-pointer">
                  Past events ({past.length})
                </summary>
                <div className="mt-4">
                  <EventList label="Past events" events={past} />
                </div>
              </details>
            </Panel>
          )}
        </>
      )}

      {myArchived.length > 0 && (
        <Panel as="div">
          <details>
            <summary className="focus-ring label-caps cursor-pointer">
              Archived ({myArchived.length})
            </summary>
            <div className="mt-4 flex flex-col gap-3">
              <p className="text-text-soft">Read-only. Open one to unarchive it.</p>
              <EventList label="Archived events" events={myArchived} readOnly />
            </div>
          </details>
        </Panel>
      )}
    </div>
  );
}
