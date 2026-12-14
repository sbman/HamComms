import { zodResolver } from '@hookform/resolvers/zod';
import {
  RACE_STATUS_LABELS,
  RACE_STATUSES,
  raceSchema,
  type RacePerson,
  type RaceStatus,
} from '@raceorg/shared';
import { useState, type ReactNode } from 'react';
import { useForm } from 'react-hook-form';
import type { z } from 'zod';
import { Button, DisplayField, FormMessage, Select } from '../../components/ui/index.ts';
import { applyServerErrors } from '../../lib/auth.ts';
import { TIME_ZONES } from '../../lib/format.ts';

const STATUS_STYLES: Record<RaceStatus, string> = {
  planned: 'border border-label text-label',
  open: 'border border-accent-text text-accent-text',
  staffed: 'border border-ok text-ok',
  completed: 'border border-dashed border-label text-label',
  cancelled: 'border border-alert text-alert',
};

/** Race status as text in a tag (FR-4.3); color always comes with words. */
export function RaceStatusTag({ status }: { status: RaceStatus }) {
  return (
    <span
      className={`inline-flex items-center rounded-[2px] px-2.5 py-1 font-readout text-sm uppercase ${STATUS_STYLES[status]}`}
    >
      {RACE_STATUS_LABELS[status]}
    </span>
  );
}

/** A titled section of a race page. */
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
export function PersonLine({ person }: { person: RacePerson }) {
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

export type RaceInput = z.output<typeof raceSchema>;
type FormInput = z.input<typeof raceSchema>;

interface RaceFormProps {
  initial: FormInput;
  /** Administrators may cancel a race or bring it back (FR-4.1). */
  canCancel: boolean;
  submitLabel: string;
  onSave: (race: RaceInput) => Promise<unknown>;
  onCancel?: () => void;
}

/** Race details (FR-4.2–4.6). */
export function RaceForm({ initial, canCancel, submitLabel, onSave, onCancel }: RaceFormProps) {
  const [message, setMessage] = useState<string | null>(null);
  const form = useForm<FormInput, unknown, RaceInput>({
    resolver: zodResolver(raceSchema),
    defaultValues: initial,
  });
  const { errors, isSubmitting } = form.formState;
  const statuses = RACE_STATUSES.filter(
    (s) => canCancel || (s === 'cancelled') === (initial.status === 'cancelled'),
  );

  return (
    <form
      noValidate
      aria-label="Race details"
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
      <DisplayField label="Race name" error={errors.name?.message} {...form.register('name')} />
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
          hint="The same as the first day for a one-day race."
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
        label="Tracking system (optional)"
        hint="How runners are tracked, e.g. a tracking app, paper logs or APRS."
        error={errors.trackingSystem?.message}
        {...form.register('trackingSystem')}
      />
      <Select
        label="Status"
        hint={canCancel ? undefined : 'Only an Administrator can cancel a race.'}
        error={errors.status?.message}
        options={statuses.map((s) => ({ value: s, label: RACE_STATUS_LABELS[s] }))}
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
