import { zodResolver } from '@hookform/resolvers/zod';
import {
  EVENT_STATUS_LABELS,
  EVENT_STATUSES,
  eventSchema,
  type EventPerson,
  type EventStatus,
  type EventSummary,
} from '@hamcomms/shared';
import { useState, type ReactNode } from 'react';
import { useForm } from 'react-hook-form';
import { Link } from 'react-router';
import type { z } from 'zod';
import { Button, DisplayField, FormMessage, Select } from '../../components/ui/index.ts';
import { applyServerErrors } from '../../lib/auth.ts';
import { formatEventDates, TIME_ZONES } from '../../lib/format.ts';

const STATUS_STYLES: Record<EventStatus, string> = {
  planned: 'border border-label text-label',
  open: 'border border-accent-text text-accent-text',
  staffed: 'border border-ok text-ok',
  completed: 'border border-dashed border-label text-label',
  cancelled: 'border border-alert text-alert',
};

/** Event status as text in a tag (FR-4.3); color always comes with words. */
export function EventStatusTag({ status }: { status: EventStatus }) {
  return (
    <span
      className={`inline-flex items-center rounded-[2px] px-2.5 py-1 font-readout text-sm uppercase ${STATUS_STYLES[status]}`}
    >
      {EVENT_STATUS_LABELS[status]}
    </span>
  );
}

/** The viewer's part in an event, in words (FR-1.18, FR-1.5). */
function roleText(event: EventSummary): string | null {
  if (event.myRoles.includes('owner')) return 'You run this';
  if (event.myRoles.includes('coordinator')) return 'You coordinate';
  return null;
}

/** One event in a list: name, status, dates, venue, size and the viewer's role. */
export function EventCard({ event }: { event: EventSummary }) {
  const role = roleText(event);
  return (
    <li className="lcd flex flex-col gap-2 p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <Link
          to={`/events/${event.id}`}
          className="focus-ring font-display text-xl font-bold tracking-[0.04em] text-accent-text uppercase underline-offset-4 hover:underline"
        >
          {event.name}
        </Link>
        <span className="flex flex-wrap gap-2">
          {event.suspended && (
            <span className="inline-flex items-center rounded-[2px] border border-alert px-2.5 py-1 font-readout text-sm text-alert uppercase">
              Suspended
            </span>
          )}
          <EventStatusTag status={event.status} />
        </span>
      </div>
      <p className="font-readout text-text">{formatEventDates(event.startDate, event.endDate)}</p>
      {event.venue && <p className="text-text-soft">{event.venue}</p>}
      <p className="label-caps">
        {event.stationCount} {event.stationCount === 1 ? 'station' : 'stations'} · {event.slotCount}{' '}
        {event.slotCount === 1 ? 'slot' : 'slots'}
        {role && ` · ${role}`}
      </p>
    </li>
  );
}

/** A titled section of an event page. */
export function Section({
  title,
  action,
  children,
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section aria-label={title} className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-lg font-bold tracking-[0.06em] text-accent-text uppercase">
          {title}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}

/** A person with whatever contact details the API allowed (TR-5.11). */
export function PersonLine({ person }: { person: EventPerson }) {
  return (
    <span className="flex flex-col">
      <span>
        {person.callsign && (
          <span className="font-readout text-accent-text">{person.callsign} </span>
        )}
        {person.fullName}
      </span>
      {(person.email || person.mobilePhone) && (
        <span className="text-sm text-text-soft">
          {person.mobilePhone && (
            <a
              className="focus-ring inline-flex min-h-6 items-center underline"
              href={`tel:${person.mobilePhone}`}
            >
              {person.mobilePhone}
            </a>
          )}
          {person.mobilePhone && person.email && ' · '}
          {person.email && (
            <a
              className="focus-ring inline-flex min-h-6 items-center underline"
              href={`mailto:${person.email}`}
            >
              {person.email}
            </a>
          )}
        </span>
      )}
    </span>
  );
}

export type EventInput = z.output<typeof eventSchema>;
type FormInput = z.input<typeof eventSchema>;

interface EventFormProps {
  initial: FormInput;
  /** Administrators may cancel an event or bring it back (FR-4.1). */
  canCancel: boolean;
  submitLabel: string;
  onSave: (event: EventInput) => Promise<unknown>;
  onCancel?: () => void;
}

/** Event details (FR-4.2–4.6). */
export function EventForm({ initial, canCancel, submitLabel, onSave, onCancel }: EventFormProps) {
  const [message, setMessage] = useState<string | null>(null);
  const form = useForm<FormInput, unknown, EventInput>({
    resolver: zodResolver(eventSchema),
    defaultValues: initial,
  });
  const { errors, isSubmitting } = form.formState;
  const statuses = EVENT_STATUSES.filter(
    (s) => canCancel || (s === 'cancelled') === (initial.status === 'cancelled'),
  );

  return (
    <form
      noValidate
      aria-label="Event details"
      className="flex max-w-xl flex-col gap-5"
      onSubmit={form.handleSubmit(async (values) => {
        setMessage(null);
        try {
          await onSave(values);
        } catch (error) {
          setMessage(applyServerErrors(error, form.setError));
        }
      })}
    >
      {message && <FormMessage tone="error">{message}</FormMessage>}
      <DisplayField label="Event name" error={errors.name?.message} {...form.register('name')} />
      <div className="grid gap-5 sm:grid-cols-2">
        <DisplayField
          label="First day"
          type="date"
          error={errors.startDate?.message}
          {...form.register('startDate')}
        />
        <DisplayField
          label="Last day"
          type="date"
          hint="The same as the first day for a one-day event."
          error={errors.endDate?.message}
          {...form.register('endDate')}
        />
      </div>
      <Select
        label="Time zone"
        hint="Station times are entered and shown in this zone."
        error={errors.timeZone?.message}
        options={TIME_ZONES.map((zone) => ({ value: zone, label: zone.replaceAll('_', ' ') }))}
        {...form.register('timeZone')}
      />
      <DisplayField
        label="Venue (optional)"
        hint="General location, e.g. the trailhead or park."
        error={errors.venue?.message}
        {...form.register('venue')}
      />
      <DisplayField
        label="Tracking method (optional)"
        hint="How runners are tracked, e.g. a tracking app, paper logs or APRS."
        error={errors.trackingMethod?.message}
        {...form.register('trackingMethod')}
      />
      <Select
        label="Status"
        hint={canCancel ? undefined : 'Only an Administrator can cancel an event.'}
        error={errors.status?.message}
        options={statuses.map((s) => ({ value: s, label: EVENT_STATUS_LABELS[s] }))}
        {...form.register('status')}
      />
      <div className="flex flex-wrap gap-3">
        <Button type="submit" disabled={isSubmitting}>
          {submitLabel}
        </Button>
        {onCancel && (
          <Button variant="secondary" onClick={onCancel}>
            Cancel
          </Button>
        )}
      </div>
    </form>
  );
}
