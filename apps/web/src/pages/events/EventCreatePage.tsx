import { useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router';
import { LoadingState, Panel } from '../../components/ui/index.ts';
import { api } from '../../lib/api.ts';
import { SESSION_KEY } from '../../lib/auth.ts';
import { useSettings } from '../../lib/profile.ts';
import { EVENTS_KEY } from '../../lib/events.ts';
import { PageHeader } from '../PageHeader.tsx';
import { eventFormValues } from './event-form.ts';
import { EventForm } from './event-parts.tsx';

/** FR-4.1: an Event Administrator creates an event, which they own (FR-1.18). */
export function EventCreatePage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const settings = useSettings();
  if (settings.isPending) return <LoadingState />;
  const today = new Date().toISOString().slice(0, 10);

  return (
    <>
      <p className="mb-2">
        <Link to="/events" className="focus-ring text-sm text-accent-text underline">
          ← All events
        </Link>
      </p>
      <PageHeader title="New event">
        Start with the details; add stations and documentation next. You’ll run the event as its
        Event Administrator, and its Event Organizers will see your contact details.
      </PageHeader>
      <Panel as="div" className="max-w-xl">
        <EventForm
          initial={eventFormValues({
            timeZone: settings.data?.defaultTimeZone ?? 'UTC',
            startDate: today,
            endDate: today,
          })}
          chooseOwner
          canCancel={false}
          submitLabel="Create event"
          onSave={async (event) => {
            const { id } = await api<{ id: string }>('/api/v1/events', {
              method: 'POST',
              body: event,
            });
            // The new event is among the session's owned events (FR-1.18).
            await queryClient.invalidateQueries({ queryKey: SESSION_KEY });
            await queryClient.invalidateQueries({ queryKey: EVENTS_KEY });
            await navigate(`/events/${id}`);
          }}
        />
      </Panel>
    </>
  );
}
