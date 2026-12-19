import { EVENT_STATUS_LABELS, EVENT_STATUSES, type EventStatus } from '@hamcomms/shared';
import { useEffect, useId, useRef, useState } from 'react';
import { FormMessage } from '../../components/ui/index.ts';
import { api, ApiError } from '../../lib/api.ts';
import { useEventChange } from '../../lib/events.ts';
import { EventStatusTag } from './event-parts.tsx';
import { STATUS_STYLES } from './event-status-rules.ts';

/**
 * An event's status where it is shown (FR-4.24). For members who may change it,
 * a disclosure button that opens the statuses to choose from and saves at once;
 * cancelling asks first. Everyone else sees the plain tag.
 */
export function EventStatusControl({
  eventId,
  eventName,
  status,
  canChange,
  canCancel,
}: {
  eventId: string;
  eventName: string;
  status: EventStatus;
  canChange: boolean;
  canCancel: boolean;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const change = useEventChange(eventId, (next: EventStatus) =>
    api(`/api/v1/events/${eventId}/status`, { method: 'PUT', body: { status: next } }),
  );

  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);

  // The edit form's rule: without the right to cancel, a cancelled event stays
  // cancelled and other events can't become cancelled.
  const choices = EVENT_STATUSES.filter(
    (s) => s !== status && (canCancel || (s !== 'cancelled' && status !== 'cancelled')),
  );
  if (!canChange || choices.length === 0) return <EventStatusTag status={status} />;

  const choose = (next: EventStatus) => {
    if (
      next === 'cancelled' &&
      !window.confirm(
        `Cancel ${eventName}? Its assigned operators are emailed that it has been cancelled.`,
      )
    )
      return;
    change.mutate(next, {
      onSuccess: () => {
        setOpen(false);
        button.current?.focus();
      },
    });
  };

  return (
    <div ref={root} className="relative inline-block">
      <button
        ref={button}
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => {
          change.reset();
          setOpen((was) => !was);
        }}
        className={`focus-ring inline-flex min-h-8 items-center gap-2 rounded-[2px] px-2.5 py-1 font-readout text-sm uppercase ${STATUS_STYLES[status]}`}
      >
        {EVENT_STATUS_LABELS[status]}{' '}
        <span className="sr-only">(change the status of {eventName})</span>
        <span aria-hidden="true">{open ? '▴' : '▾'}</span>
      </button>
      {open && (
        <div
          id={panelId}
          className="absolute left-0 z-30 mt-2 w-56 rounded border border-line bg-panel p-3 shadow-lg"
        >
          <p className="label-caps mb-2">Change the status to</p>
          {change.isError && (
            <FormMessage tone="error">
              {change.error instanceof ApiError ? change.error.message : 'That didn’t work.'}
            </FormMessage>
          )}
          <ul className="flex flex-col gap-2">
            {choices.map((s) => (
              <li key={s}>
                <button
                  type="button"
                  disabled={change.isPending}
                  onClick={() => choose(s)}
                  className="focus-ring key-face flex h-11 w-full items-center px-3 font-display text-xs font-semibold tracking-[0.1em] text-text uppercase"
                >
                  {EVENT_STATUS_LABELS[s]}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
