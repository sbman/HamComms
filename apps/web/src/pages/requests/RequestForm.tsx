import { zodResolver } from '@hookform/resolvers/zod';
import {
  AVAILABILITIES,
  AVAILABILITY_LABELS,
  eventRequestSchema,
  utcToZoned,
  type GearItem,
  type MyEventRequest,
  type Station,
} from '@hamcomms/shared';
import { useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { Link } from 'react-router';
import type { z } from 'zod';
import {
  Button,
  DisplayField,
  FormMessage,
  GearIcon,
  LedSwitch,
  Select,
  TextAreaField,
  ToggleChip,
} from '../../components/ui/index.ts';
import { applyServerErrors } from '../../lib/auth.ts';
import { formatOpenHours, timeZoneAbbreviation } from '../../lib/format.ts';
import type { RequestInput } from '../../lib/requests.ts';

type FormInput = z.input<typeof eventRequestSchema>;

const smallKey =
  'focus-ring key-face h-11 min-w-11 px-3 font-display text-xs font-semibold tracking-[0.08em] uppercase disabled:cursor-not-allowed disabled:opacity-40';

const stationLabel = (s: { number: number; name: string }) =>
  `${String(s.number).padStart(2, '0')} ${s.name}`;

interface RequestFormProps {
  request: MyEventRequest | null;
  stations: Station[];
  gear: GearItem[];
  timeZone: string;
  /** First and last station times, as defaults for a partial time window. */
  eventDay: { from: string; until: string };
  submitLabel: string;
  onSave: (input: RequestInput) => Promise<unknown>;
  onCancel?: () => void;
}

/** A request to work an event (FR-10.1–10.5). */
export function RequestForm({
  request,
  stations,
  gear,
  timeZone,
  eventDay,
  submitLabel,
  onSave,
  onCancel,
}: RequestFormProps) {
  const [message, setMessage] = useState<string | null>(null);
  const live = request?.status === 'withdrawn' ? null : request;
  const form = useForm<FormInput, unknown, RequestInput>({
    resolver: zodResolver(eventRequestSchema),
    defaultValues: {
      availability: live?.availability ?? 'available',
      stationIds: request?.stations.map((s) => s.id) ?? [],
      anyStation: live?.anyStation ?? false,
      gearItemIds: request?.gear.map((g) => g.id) ?? [],
      availableFrom: request?.availableFrom ? utcToZoned(request.availableFrom, timeZone) : null,
      availableUntil: request?.availableUntil ? utcToZoned(request.availableUntil, timeZone) : null,
      notes: request?.notes ?? '',
    },
  });
  const { errors, isSubmitting } = form.formState;
  const availability = useWatch({ control: form.control, name: 'availability' });
  const partial = useWatch({ control: form.control, name: 'availableFrom' }) !== null;
  const declined = availability === 'not_available';
  const anyStation = useWatch({ control: form.control, name: 'anyStation' });
  const hours = (s: Station) => formatOpenHours(s.opensAt, s.closesAt, timeZone);
  const zone = stations[0] ? timeZoneAbbreviation(timeZone, stations[0].opensAt.slice(0, 10)) : '';

  return (
    <>
      <form
        noValidate
        aria-label="Request to work"
        className="flex flex-col gap-6"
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

        <fieldset className="flex flex-col gap-2">
          <legend className="label-caps mb-2">Your availability</legend>
          <div className="flex flex-wrap gap-2">
            {AVAILABILITIES.map((value) => (
              <label
                key={value}
                className="focus-within:focus-ring flex h-11 cursor-pointer items-center gap-2 rounded border border-key-border bg-key px-4 has-checked:border-accent-fill has-checked:bg-lcd has-checked:text-accent-text"
              >
                <input
                  type="radio"
                  value={value}
                  className="size-4 accent-[var(--ro-accent-fill)]"
                  {...form.register('availability')}
                />
                {AVAILABILITY_LABELS[value]}
              </label>
            ))}
          </div>
          {errors.availability && (
            <p role="alert" className="text-sm text-alert">
              {errors.availability.message}
            </p>
          )}
        </fieldset>

        {!declined && (
          <>
            <Controller
              control={form.control}
              name="stationIds"
              render={({ field }) => {
                const chosen = field.value
                  .map((id) => stations.find((s) => s.id === id))
                  .filter((s): s is Station => Boolean(s));
                const others = stations.filter((s) => !field.value.includes(s.id));
                const move = (from: number, to: number) => {
                  const next = [...field.value];
                  const [id] = next.splice(from, 1);
                  next.splice(to, 0, id!);
                  field.onChange(next);
                };
                return (
                  <fieldset className="flex flex-col gap-3" aria-describedby="station-times">
                    <legend className="label-caps mb-1">Stations, in order of preference</legend>
                    <p id="station-times" className="text-sm text-text-soft">
                      Each station’s open hours are shown in event time{zone && ` (${zone})`}.
                    </p>
                    {chosen.length === 0 ? (
                      <p className="text-text-soft">
                        {anyStation
                          ? 'Any station: you’ll work wherever you’re needed.'
                          : 'Choose one or more stations, or Any station.'}
                      </p>
                    ) : (
                      <ol aria-label="Your station choices" className="flex flex-col gap-2">
                        {chosen.map((station, i) => (
                          <li
                            key={station.id}
                            className="flex flex-wrap items-center gap-2 border-b border-line pb-2"
                          >
                            <span className="font-readout text-accent-text">{i + 1}.</span>
                            <span className="flex min-w-40 flex-1 flex-col">
                              <span>{stationLabel(station)}</span>
                              <span className="font-readout text-sm text-text-soft">
                                {hours(station)}
                              </span>
                            </span>
                            <button
                              type="button"
                              className={smallKey}
                              disabled={i === 0}
                              onClick={() => move(i, i - 1)}
                            >
                              <span aria-hidden="true">▲</span>
                              <span className="sr-only">Move {station.name} up</span>
                            </button>
                            <button
                              type="button"
                              className={smallKey}
                              disabled={i === chosen.length - 1}
                              onClick={() => move(i, i + 1)}
                            >
                              <span aria-hidden="true">▼</span>
                              <span className="sr-only">Move {station.name} down</span>
                            </button>
                            <button
                              type="button"
                              className={`${smallKey} text-alert`}
                              onClick={() =>
                                field.onChange(field.value.filter((id) => id !== station.id))
                              }
                            >
                              Remove <span className="sr-only">{station.name}</span>
                            </button>
                          </li>
                        ))}
                      </ol>
                    )}
                    {others.length > 0 && (
                      <Select
                        label="Add a station"
                        value=""
                        onChange={(e) => {
                          if (e.target.value) field.onChange([...field.value, e.target.value]);
                        }}
                        options={[
                          { value: '', label: 'Choose a station' },
                          ...others.map((s) => ({
                            value: s.id,
                            label: `${stationLabel(s)} · ${hours(s)}`,
                          })),
                        ]}
                      />
                    )}
                    <LedSwitch
                      label={
                        chosen.length > 0
                          ? 'Or any other station where I’m needed'
                          : 'Any station where I’m needed'
                      }
                      checked={anyStation}
                      onChange={(on) => {
                        form.setValue('anyStation', on);
                        if (form.formState.isSubmitted) void form.trigger('stationIds');
                      }}
                    />
                    {errors.stationIds && (
                      <p role="alert" className="text-sm text-alert">
                        {errors.stationIds.message}
                      </p>
                    )}
                  </fieldset>
                );
              }}
            />

            <Controller
              control={form.control}
              name="gearItemIds"
              render={({ field }) => (
                <fieldset className="flex flex-col gap-2">
                  <legend className="label-caps mb-1">Gear you can bring</legend>
                  {gear.length === 0 ? (
                    <p className="text-text-soft">
                      Your gear list is empty.{' '}
                      <Link to="/profile/gear" className="focus-ring text-accent-text underline">
                        Add your gear
                      </Link>{' '}
                      to offer it here.
                    </p>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {gear.map((item) => (
                        <ToggleChip
                          key={item.id}
                          pressed={field.value.includes(item.id)}
                          onChange={(on) =>
                            field.onChange(
                              on
                                ? [...field.value, item.id]
                                : field.value.filter((id) => id !== item.id),
                            )
                          }
                          className="normal-case"
                        >
                          {item.icon && <GearIcon name={item.icon} size={20} />}
                          {item.description ?? item.categoryName}
                        </ToggleChip>
                      ))}
                    </div>
                  )}
                </fieldset>
              )}
            />

            <div className="flex flex-col gap-4">
              <LedSwitch
                label="I’m available for only part of the event"
                checked={partial}
                onChange={(on) => {
                  form.setValue('availableFrom', on ? eventDay.from : null);
                  form.setValue('availableUntil', on ? eventDay.until : null);
                }}
              />
              {partial && (
                <div className="grid gap-5 sm:grid-cols-2">
                  <DisplayField
                    label="Available from"
                    type="datetime-local"
                    hint="Event time."
                    error={errors.availableFrom?.message}
                    {...form.register('availableFrom')}
                  />
                  <DisplayField
                    label="Available until"
                    type="datetime-local"
                    hint="Event time."
                    error={errors.availableUntil?.message}
                    {...form.register('availableUntil')}
                  />
                </div>
              )}
            </div>
          </>
        )}

        <TextAreaField
          label="Notes for the Coordinator (optional)"
          error={errors.notes?.message}
          {...form.register('notes')}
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
    </>
  );
}
