import { zodResolver } from '@hookform/resolvers/zod';
import {
  EVENT_STATUS_LABELS,
  EVENT_STATUSES,
  EVENT_VISIBILITIES,
  EVENT_VISIBILITY_HELP,
  EVENT_VISIBILITY_LABELS,
  eventSchema,
  formatDistance,
  OSM_ATTRIBUTION,
  regionLabel,
  type DistanceUnit,
  type EventPerson,
  type EventStatus,
  type EventSummary,
  type GroupRef,
  type PlaceMatch,
  type StaffAssignment,
} from '@hamcomms/shared';
import { useState, type ReactNode } from 'react';
import { useForm, useWatch, type UseFormReturn } from 'react-hook-form';
import { Link } from 'react-router';
import type { z } from 'zod';
import {
  Button,
  DisplayField,
  FormMessage,
  MapPointPicker,
  Panel,
  Select,
} from '../../components/ui/index.ts';
import { ApiError } from '../../lib/api.ts';
import { applyServerErrors } from '../../lib/auth.ts';
import { useEventTypes, usePlaceLookup } from '../../lib/events.ts';
import { useManagedGroups } from '../../lib/groups.ts';
import { coordinateText, pointFrom, useMapSource, usePlaceReverse } from '../../lib/maps.ts';
import { formatEventDates, TIME_ZONES } from '../../lib/format.ts';
import { eventFormSchema, type EventFormInput } from './event-form.ts';
import { EventStatusControl } from './event-status.tsx';
import { STATUS_STYLES, statusRights } from './event-status-rules.ts';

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

/** A small labelled tag; color always comes with words. */
export function Tag({
  children,
  tone = 'plain',
}: {
  children: ReactNode;
  tone?: 'plain' | 'accent';
}) {
  return (
    <span
      className={`inline-flex items-center rounded-[2px] border px-2.5 py-1 font-readout text-sm uppercase ${
        tone === 'accent' ? 'border-accent-text text-accent-text' : 'border-label text-label'
      }`}
    >
      {children}
    </span>
  );
}

/** What connects the viewer to an event, in words (FR-1.18, FR-1.5, FR-19.6). */
function roleText(event: EventSummary): string | null {
  if (event.myRoles.includes('owner'))
    return event.ownerGroup ? 'Your group runs this' : 'You run this';
  if (event.myRoles.includes('coordinator')) return 'You coordinate';
  if (event.myRoles.includes('organizer')) return 'You’re its Event Organizer';
  if (event.assigned) return 'You’re assigned';
  if (event.myRequest && event.myRequest.status !== 'withdrawn') return 'You asked to work this';
  return null;
}

/** One event in a list: name, status, dates, venue, size and the viewer's role. */
export function EventCard({
  event,
  unit,
  statusEditable = true,
}: {
  event: EventSummary;
  unit?: DistanceUnit;
  /** Off for read-only lists, such as archived events (FR-15.6). */
  statusEditable?: boolean;
}) {
  const role = roleText(event);
  return (
    <Panel variant="item" as="li" className="gap-2">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <Link
          to={`/events/${event.id}`}
          className="focus-ring font-display text-xl font-bold tracking-[0.04em] text-accent-text uppercase underline-offset-4 hover:underline"
        >
          {event.name}
        </Link>
        <span className="flex flex-wrap gap-2">
          {event.ownerGroup?.verifiedClub && <Tag tone="accent">Verified club</Tag>}
          {event.invited && <Tag tone="accent">Invited</Tag>}
          {event.visibility === 'group' && <Tag>Group</Tag>}
          {event.visibility === 'invite' && <Tag>Invite only</Tag>}
          {event.suspended && (
            <span className="inline-flex items-center rounded-[2px] border border-alert px-2.5 py-1 font-readout text-sm text-alert uppercase">
              Suspended
            </span>
          )}
          <EventStatusControl
            eventId={event.id}
            eventName={event.name}
            status={event.status}
            {...(statusEditable ? statusRights(event) : { canChange: false, canCancel: false })}
          />
        </span>
      </div>
      <p className="font-readout text-text">{formatEventDates(event.startDate, event.endDate)}</p>
      <p className="text-text-soft">
        {[event.eventTypeName, regionLabel(event), event.venue, event.ownerGroup?.name]
          .filter(Boolean)
          .join(' · ')}
      </p>
      <p className="label-caps">
        {event.stationCount} {event.stationCount === 1 ? 'station' : 'stations'} · {event.slotCount}{' '}
        {event.slotCount === 1 ? 'slot' : 'slots'}
        {event.openPositions > 0 &&
          ` · ${event.openPositions} ${event.openPositions === 1 ? 'operator' : 'operators'} still needed`}
        {role && ` · ${role}`}
      </p>
      {(event.distanceKm !== null || event.gearNeeded.length > 0) && (
        <p className="text-sm text-text-soft">
          {[
            unit && event.distanceKm !== null
              ? `${formatDistance(event.distanceKm, unit)} away`
              : null,
            event.gearNeeded.length > 0 ? `Gear needed: ${event.gearNeeded.join(', ')}` : null,
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>
      )}
    </Panel>
  );
}

/** FR-11.9: marks a helper who isn't on HamComms. */
export function NotOnHamComms() {
  return <Tag>Not on HamComms</Tag>;
}

/** FR-11.11: a helper's gear and notes, when the viewer may see them. */
export function HelperDetails({ helper }: { helper: StaffAssignment['helper'] }) {
  const parts = [
    helper?.gear?.length ? `Brings: ${helper.gear.join(', ')}` : null,
    helper?.notes ?? null,
  ].filter(Boolean);
  if (parts.length === 0) return null;
  return <span className="text-sm text-text-soft">{parts.join(' · ')}</span>;
}

/** A titled section of an event page: a section panel (NFR-1.7). */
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
    <Panel heading={title} action={action}>
      {children}
    </Panel>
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

interface EventFormProps {
  initial: EventFormInput;
  /** The group it is limited to now, kept as a choice even if the user doesn't manage it. */
  currentVisibleGroup?: GroupRef | null;
  /** Creating: offer to have a group the user manages own it (FR-17.10). */
  chooseOwner?: boolean;
  /** The event's type when it has been retired, so it can stay chosen. */
  currentTypeName?: string;
  /** The event's Event Administrator may cancel it or bring it back (FR-4.1). */
  canCancel: boolean;
  submitLabel: string;
  onSave: (event: EventInput) => Promise<unknown>;
  onCancel?: () => void;
}

/**
 * The place: looked up from text on request (TR-2.14), with the region and a
 * suggested time zone filled in from the match; or typed by hand when the
 * lookup can't help (NFR-3.7).
 */
function PlaceFields({ form }: { form: UseFormReturn<EventFormInput, unknown, EventInput> }) {
  const lookup = usePlaceLookup();
  const [matches, setMatches] = useState<PlaceMatch[] | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const { errors } = form.formState;
  const geocoded = useWatch({ control: form.control, name: 'geocoded' });
  const mapSource = useMapSource();
  const reverse = usePlaceReverse();
  const point = pointFrom(
    useWatch({ control: form.control, name: 'latitude' }),
    useWatch({ control: form.control, name: 'longitude' }),
  );

  const find = () => {
    setNote(null);
    setMatches(null);
    const query = (form.getValues('location') ?? '').trim();
    if (query.length < 3) {
      form.setError('location', { message: 'Enter the place to look up first.' });
      return;
    }
    lookup.mutate(query, {
      onSuccess: (places) => {
        setMatches(places);
        if (places.length === 0)
          setNote('Nothing matched. Try other words, or type the region below.');
      },
      onError: (e) =>
        setNote(
          e instanceof ApiError ? e.message : 'The lookup didn’t work. Type the region below.',
        ),
    });
  };

  const choose = (place: PlaceMatch) => {
    const set = (name: keyof EventFormInput, value: string | boolean) =>
      form.setValue(name, value, { shouldDirty: true, shouldValidate: false });
    set('latitude', place.latitude.toString());
    set('longitude', place.longitude.toString());
    set('countryCode', place.countryCode ?? '');
    set('regionName', place.regionName ?? '');
    set('regionCode', place.regionCode ?? '');
    set('county', place.county ?? '');
    set('locality', place.locality ?? '');
    set('geocoded', true);
    if (place.timeZone && place.timeZone !== form.getValues('timeZone')) {
      set('timeZone', place.timeZone);
      setNote(`Time zone set to ${place.timeZone.replaceAll('_', ' ')}, from the place.`);
    } else setNote(null);
    setMatches(null);
  };

  return (
    <fieldset className="flex flex-col gap-4">
      <legend className="label-caps mb-1">Place</legend>
      <DisplayField
        label="Address or place"
        hint="E.g. a town, park or street address. Look it up to fill in the region and time zone."
        error={errors.location?.message}
        {...form.register('location')}
      />
      <div>
        <Button variant="secondary" disabled={lookup.isPending} onClick={find}>
          {lookup.isPending ? 'Looking up…' : 'Look up place'}
        </Button>
      </div>
      {note && (
        <p role="status" className="text-sm text-text-soft">
          {note}
        </p>
      )}
      {matches && matches.length > 0 && (
        <div className="flex flex-col gap-2">
          <ul aria-label="Places found" className="flex flex-col gap-2">
            {matches.map((place, i) => (
              <li key={i}>
                <button
                  type="button"
                  className="focus-ring key-face w-full px-4 py-3 text-left"
                  onClick={() => choose(place)}
                >
                  {place.label}
                </button>
              </li>
            ))}
          </ul>
          <p className="text-xs text-text-soft">{OSM_ATTRIBUTION}</p>
        </div>
      )}
      {/* FR-4.25: the place on the map, to confirm or set by hand. */}
      <MapPointPicker
        source={mapSource}
        value={point}
        label="Map for the event’s place"
        hint="Check the point on the map. Click or tap, or drag the marker, to move it; find the address there to fill in the place."
        onChange={(p) => {
          form.setValue('latitude', coordinateText(p.latitude), { shouldDirty: true });
          form.setValue('longitude', coordinateText(p.longitude), { shouldDirty: true });
          form.setValue('geocoded', false);
        }}
        findAddress={(p) => reverse.mutateAsync(p)}
        onUseAddress={(place) => {
          form.setValue('location', place.label.slice(0, 300), { shouldDirty: true });
          choose(place);
        }}
      />
      <div className="grid gap-5 sm:grid-cols-[8rem_1fr_9rem]">
        <DisplayField
          label="Country code"
          hint="E.g. US, CA, GB."
          maxLength={2}
          error={errors.countryCode?.message}
          {...form.register('countryCode')}
        />
        <DisplayField
          label="Region"
          hint="State, province or nation."
          error={errors.regionName?.message}
          {...form.register('regionName')}
        />
        <DisplayField
          label="Region code (optional)"
          hint="E.g. US-CO."
          error={errors.regionCode?.message}
          {...form.register('regionCode')}
        />
      </div>
      <div className="grid gap-5 sm:grid-cols-2">
        <DisplayField
          label="County or district"
          hint="E.g. Larimer County. Operators search by it."
          error={errors.county?.message}
          {...form.register('county')}
        />
        <DisplayField
          label="City or town (optional)"
          error={errors.locality?.message}
          {...form.register('locality')}
        />
      </div>
      <div className="grid gap-5 sm:grid-cols-2">
        <DisplayField
          label="Latitude (optional)"
          inputMode="decimal"
          error={errors.latitude?.message}
          {...form.register('latitude', {
            onChange: () => form.setValue('geocoded', false),
          })}
        />
        <DisplayField
          label="Longitude (optional)"
          inputMode="decimal"
          error={errors.longitude?.message}
          {...form.register('longitude', {
            onChange: () => form.setValue('geocoded', false),
          })}
        />
      </div>
      {geocoded && <p className="text-xs text-text-soft">Place found with {OSM_ATTRIBUTION}.</p>}
    </fieldset>
  );
}

/** Who can see the event (FR-4.18, FR-4.23). */
function VisibilityFields({
  form,
  groups,
}: {
  form: UseFormReturn<EventFormInput, unknown, EventInput>;
  /** Groups the event can be limited to: those the user manages (FR-4.19). */
  groups: GroupRef[];
}) {
  const visibility = useWatch({ control: form.control, name: 'visibility' });
  const { errors } = form.formState;
  // The Group choice needs a group to choose.
  const choices = EVENT_VISIBILITIES.filter((v) => v !== 'group' || groups.length > 0);
  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="label-caps mb-1">Who can see it</legend>
      {choices.map((value) => (
        <label key={value} className="flex min-h-11 items-start gap-3">
          <input
            type="radio"
            value={value}
            className="mt-1 size-5 accent-[var(--ro-accent-fill)]"
            {...form.register('visibility')}
          />
          <span>
            <span className="font-semibold">{EVENT_VISIBILITY_LABELS[value]}</span>
            <span className="block text-sm text-text-soft">{EVENT_VISIBILITY_HELP[value]}</span>
          </span>
        </label>
      ))}
      {visibility === 'group' && (
        <Select
          label="Group"
          hint="Only its members see the event. Choose from the groups you manage."
          error={errors.visibleGroupId?.message}
          options={[
            { value: '', label: 'Choose a group' },
            ...groups.map((g) => ({ value: g.id, label: g.name })),
          ]}
          {...form.register('visibleGroupId')}
        />
      )}
      {visibility === 'public' && (
        <label className="flex min-h-11 items-center gap-3">
          <input
            type="checkbox"
            className="size-5 accent-[var(--ro-accent-fill)]"
            {...form.register('publicListing')}
          />
          Show a summary (no name or place) on the public page
        </label>
      )}
    </fieldset>
  );
}

/** Event details (FR-4.2–4.6, FR-4.13, FR-4.14, FR-4.18). */
export function EventForm({
  initial,
  currentVisibleGroup,
  chooseOwner = false,
  currentTypeName,
  canCancel,
  submitLabel,
  onSave,
  onCancel,
}: EventFormProps) {
  const [message, setMessage] = useState<string | null>(null);
  const types = useEventTypes();
  const managed = useManagedGroups();
  const groupChoices: GroupRef[] = [
    ...managed.data.map((g) => ({ id: g.id, name: g.name, verifiedClub: g.verifiedClub })),
    ...(currentVisibleGroup && !managed.data.some((g) => g.id === currentVisibleGroup.id)
      ? [currentVisibleGroup]
      : []),
  ];
  const form = useForm<EventFormInput, unknown, EventInput>({
    resolver: zodResolver(eventFormSchema),
    defaultValues: initial,
  });
  const { errors, isSubmitting } = form.formState;
  const statuses = EVENT_STATUSES.filter(
    (s) => canCancel || (s === 'cancelled') === (initial.status === 'cancelled'),
  );
  const typeOptions = [
    { value: '', label: types.isPending ? 'Loading…' : 'Choose the kind of event' },
    ...(types.data ?? []).map((t) => ({ value: t.id, label: t.name })),
    ...(initial.eventTypeId && types.data && !types.data.some((t) => t.id === initial.eventTypeId)
      ? [{ value: initial.eventTypeId, label: `${currentTypeName ?? 'Current type'} (retired)` }]
      : []),
  ];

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
      <Select
        label="Kind of event"
        error={errors.eventTypeId?.message}
        options={typeOptions}
        {...form.register('eventTypeId')}
      />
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
      <DisplayField
        label="Venue (optional)"
        hint="Its name, e.g. the trailhead or park."
        error={errors.venue?.message}
        {...form.register('venue')}
      />
      <PlaceFields form={form} />
      <Select
        label="Time zone"
        hint="Station times are entered and shown in this zone."
        error={errors.timeZone?.message}
        options={TIME_ZONES.map((zone) => ({ value: zone, label: zone.replaceAll('_', ' ') }))}
        {...form.register('timeZone')}
      />
      <DisplayField
        label="Tracking method (optional)"
        hint="How participants are tracked, e.g. a tracking app, paper logs or APRS."
        error={errors.trackingMethod?.message}
        {...form.register('trackingMethod')}
      />
      <Select
        label="Status"
        hint={
          canCancel
            ? 'A Draft is seen only by you and the event’s Coordinators.'
            : 'A Draft is seen only by the event’s managers. Only its Event Administrator can cancel it.'
        }
        error={errors.status?.message}
        options={statuses.map((s) => ({ value: s, label: EVENT_STATUS_LABELS[s] }))}
        {...form.register('status')}
      />
      {chooseOwner && managed.data.length > 0 && (
        <Select
          label="Run it as"
          hint="A group’s event is run by all its Group Managers."
          options={[
            { value: '', label: 'Myself' },
            ...managed.data.map((g) => ({ value: g.id, label: g.name })),
          ]}
          {...form.register('ownerGroupId')}
        />
      )}
      <VisibilityFields form={form} groups={groupChoices} />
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
