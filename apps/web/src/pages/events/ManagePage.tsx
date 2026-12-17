import type { EventSummary } from '@hamcomms/shared';
import { Link } from 'react-router';
import {
  Button,
  EmptyState,
  ErrorState,
  FormMessage,
  LoadingState,
} from '../../components/ui/index.ts';
import { ApiError } from '../../lib/api.ts';
import { useSession } from '../../lib/auth.ts';
import { useAnswerTransfer, useArchivedEvents, useTransferOffers } from '../../lib/event-admin.ts';
import { useEvents } from '../../lib/events.ts';
import { formatEventDates } from '../../lib/format.ts';
import { PageHeader } from '../PageHeader.tsx';
import { EventCard } from './event-parts.tsx';

function EventList({ label, events }: { label: string; events: EventSummary[] }) {
  return (
    <ul aria-label={label} className="grid max-w-5xl gap-3 lg:grid-cols-2">
      {events.map((event) => (
        <EventCard key={event.id} event={event} />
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
    <section aria-labelledby="offers-heading" className="flex flex-col gap-3">
      <h2 id="offers-heading" className="label-caps">
        Offered to you
      </h2>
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
          <li key={offer.id} className="lcd flex flex-col gap-3 p-4">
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
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * Events I manage: events the user runs as their Event Administrator
 * (FR-1.18) or coordinates (FR-1.6), offers of events from other Event
 * Administrators (FR-4.16), and their archived events (FR-15.4).
 */
export function ManagePage() {
  const { data: user } = useSession();
  const events = useEvents();
  const archived = useArchivedEvents(user?.isEventAdmin === true);
  if (!user) return null;

  const owned = (events.data ?? []).filter((e) => e.myRoles.includes('owner'));
  // Administrators get every archived event from the API; here, only their own.
  const myArchived = (archived.data ?? []).filter((e) => e.myRoles.includes('owner'));
  const coordinated = (events.data ?? []).filter(
    (e) => e.myRoles.includes('coordinator') && !e.myRoles.includes('owner'),
  );

  return (
    <div className="flex flex-col gap-10">
      <div>
        <PageHeader title="Events I manage">
          The events you run as their Event Administrator and the events you coordinate.
        </PageHeader>
        {user.isEventAdmin ? (
          <Link
            to="/events/new"
            className="focus-ring inline-flex h-11 items-center rounded bg-accent px-5 font-display text-sm font-bold tracking-[0.1em] text-on-accent uppercase"
          >
            New event
          </Link>
        ) : (
          <p className="text-text-soft">
            To create events of your own,{' '}
            <Link to="/profile/event-admin" className="focus-ring text-accent-text underline">
              become an Event Administrator
            </Link>
            .
          </p>
        )}
      </div>

      <TransferOffers canAccept={user.isEventAdmin} />

      {events.isPending ? (
        <LoadingState />
      ) : events.isError ? (
        <ErrorState message="Couldn't load the events." onRetry={() => void events.refetch()} />
      ) : (
        <>
          {(user.isEventAdmin || owned.length > 0) && (
            <section aria-labelledby="owned-heading" className="flex flex-col gap-3">
              <h2 id="owned-heading" className="label-caps">
                Events you run
              </h2>
              {owned.length === 0 ? (
                <EmptyState title="No events yet">
                  Create an event, or accept one another Event Administrator offers you.
                </EmptyState>
              ) : (
                <EventList label="Events you run" events={owned} />
              )}
            </section>
          )}
          {coordinated.length > 0 && (
            <section aria-labelledby="coordinated-heading" className="flex flex-col gap-3">
              <h2 id="coordinated-heading" className="label-caps">
                Events you coordinate
              </h2>
              <EventList label="Events you coordinate" events={coordinated} />
            </section>
          )}
        </>
      )}

      {myArchived.length > 0 && (
        <section aria-labelledby="archived-heading" className="flex flex-col gap-3">
          <h2 id="archived-heading" className="label-caps">
            Archived
          </h2>
          <p className="text-text-soft">Read-only. Open one to unarchive it.</p>
          <EventList label="Archived events" events={myArchived} />
        </section>
      )}
    </div>
  );
}
