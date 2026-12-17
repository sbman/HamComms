import type { EventDetail } from '@hamcomms/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { Button, DisplayField, FormMessage } from '../../components/ui/index.ts';
import { api, ApiError } from '../../lib/api.ts';
import { useArchiveChange } from '../../lib/admin.ts';
import { EVENTS_KEY } from '../../lib/events.ts';
import { Section } from './event-parts.tsx';

/** Administrator-only: copy an event for next year (FR-4.10), archive it (FR-15.1) or delete it (FR-4.1, FR-4.11). */
export function EventAdminActions({ event, nextYear }: { event: EventDetail; nextYear: string }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [name, setName] = useState(event.name);
  const [startDate, setStartDate] = useState(nextYear);
  const [error, setError] = useState<{ fields?: Record<string, string>; text: string } | null>(
    null,
  );
  const [busy, setBusy] = useState(false);

  const fail = (e: unknown) =>
    setError(
      e instanceof ApiError
        ? { text: e.message, fields: e.fields }
        : { text: 'The change could not be saved.' },
    );

  const copy = async () => {
    setError(null);
    setBusy(true);
    try {
      const { id } = await api<{ id: string }>(`/api/v1/events/${event.id}/copy`, {
        method: 'POST',
        body: { name: name.trim(), startDate },
      });
      await queryClient.invalidateQueries({ queryKey: EVENTS_KEY });
      await navigate(`/events/${id}`);
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };

  const archive = useArchiveChange();
  const setArchived = (archived: boolean) => {
    // FR-15.8: archiving needs confirmation.
    const question = archived
      ? `Archive ${event.name}? It and its stations, requests, assignments and reports leave everyday lists and become read-only. Its history is kept, and you can unarchive it from Administration › Archive.`
      : `Unarchive ${event.name}? It returns to the event lists exactly as it was.`;
    if (!window.confirm(question)) return;
    setError(null);
    archive.mutate(
      { type: 'events', ids: [event.id], archived },
      {
        onSuccess: () =>
          void queryClient
            .invalidateQueries({ queryKey: ['event', event.id] })
            .then(() => (archived ? navigate('/admin/archive') : undefined)),
        onError: fail,
      },
    );
  };

  const remove = async () => {
    // FR-4.11: archiving keeps history; deleting doesn't.
    if (
      !window.confirm(
        `Delete ${event.name}? Its stations, documentation and files are deleted too. This can’t be undone.`,
      )
    )
      return;
    setError(null);
    setBusy(true);
    try {
      await api(`/api/v1/events/${event.id}`, { method: 'DELETE' });
      queryClient.removeQueries({ queryKey: ['event', event.id] });
      await queryClient.invalidateQueries({ queryKey: EVENTS_KEY });
      await navigate('/events');
    } catch (e) {
      fail(e);
      setBusy(false);
    }
  };

  return (
    <Section title="Administration">
      {error && <FormMessage tone="error">{error.text}</FormMessage>}
      <form
        aria-label="Copy event"
        className="lcd flex flex-col gap-4 p-4"
        onSubmit={(e) => {
          e.preventDefault();
          void copy();
        }}
      >
        <p className="text-sm text-text-soft">
          Start a new event from this one, e.g. next year’s event. Stations (moved to the new
          dates), required gear, contacts, documentation, guidelines and files are copied.
          Coordinators and staffing are not.
        </p>
        <DisplayField
          label="New event name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          error={error?.fields?.name}
        />
        <DisplayField
          label="New first day"
          type="date"
          value={startDate}
          onChange={(e) => setStartDate(e.target.value)}
          error={error?.fields?.startDate}
        />
        <div>
          <Button type="submit" variant="secondary" disabled={busy || !name.trim()}>
            Copy event
          </Button>
        </div>
      </form>
      <div className="flex flex-col items-start gap-2">
        {event.archived ? (
          <Button
            variant="secondary"
            disabled={archive.isPending}
            onClick={() => setArchived(false)}
          >
            Unarchive event
          </Button>
        ) : (
          <>
            <Button
              variant="secondary"
              disabled={archive.isPending}
              onClick={() => setArchived(true)}
            >
              Archive event
            </Button>
            <p className="text-sm text-text-soft">
              Archiving keeps the event’s history but takes it out of everyday lists.
            </p>
          </>
        )}
        <Button variant="danger" disabled={busy} onClick={() => void remove()}>
          Delete event
        </Button>
      </div>
    </Section>
  );
}
