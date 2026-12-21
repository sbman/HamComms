import { zodResolver } from '@hookform/resolvers/zod';
import {
  mapLink,
  nextStationNumber,
  stationFieldsSchema,
  stationRules,
  utcToZoned,
  type GearCategory,
  type Station,
  type stationSchema,
} from '@hamcomms/shared';
import { useState, type ReactNode } from 'react';
import { Controller, useFieldArray, useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';
import {
  Button,
  DisplayField,
  FormMessage,
  Panel,
  GearIcon,
  LedSwitch,
  MapPointPicker,
  Select,
  type LatLon,
  type MapMarker,
  Stepper,
  TextAreaField,
} from '../../components/ui/index.ts';
import { applyServerErrors } from '../../lib/auth.ts';
import { formatOpenHours } from '../../lib/format.ts';
import { coordinateText, pointFrom, useMapSource, usePlaceReverse } from '../../lib/maps.ts';

/** One station: number, name, hours, slots, location and required gear (FR-5, FR-6.3). */
export function StationCard({
  station,
  timeZone,
  actions,
}: {
  station: Station;
  timeZone: string;
  actions?: ReactNode;
}) {
  const map = mapLink(station);
  return (
    <Panel variant="item" as="li">
      <div className="flex flex-wrap items-start gap-3">
        <span
          className="readout-glow min-w-12 font-readout text-[28px] leading-none text-accent-text"
          aria-hidden="true"
        >
          {String(station.number).padStart(2, '0')}
        </span>
        <div className="min-w-48 flex-1">
          <h3 className="font-display text-lg font-bold tracking-[0.04em] uppercase">
            <span className="sr-only">Station {station.number}:</span> {station.name}
          </h3>
          {(station.isNetControl || station.isMobile) && (
            <p className="my-1 flex flex-wrap gap-2">
              {station.isNetControl && (
                <span className="inline-flex items-center rounded-[2px] bg-accent px-2.5 py-1 font-readout text-sm text-on-accent uppercase">
                  Net Control
                </span>
              )}
              {station.isMobile && (
                <span className="inline-flex items-center rounded-[2px] border border-accent-text px-2.5 py-1 font-readout text-sm text-accent-text uppercase">
                  Mobile
                </span>
              )}
            </p>
          )}
          <p className="font-readout text-text">
            {formatOpenHours(station.opensAt, station.closesAt, timeZone)}
          </p>
          <p className="label-caps">
            {station.slots} operator {station.slots === 1 ? 'slot' : 'slots'}
          </p>
        </div>
        {actions && <div className="flex gap-2 sm:ml-auto">{actions}</div>}
      </div>
      {(station.location || map) && (
        <p className="text-text-soft">
          {station.location}
          {station.location && map && ' · '}
          {map && (
            // FR-5.8: a map link for stations with coordinates.
            <a
              className="focus-ring text-accent-text underline"
              href={map}
              target="_blank"
              rel="noopener noreferrer"
            >
              Map <span className="sr-only">of {station.name} (opens in a new tab)</span>
            </a>
          )}
        </p>
      )}
      {station.notes && (
        <p className="text-sm whitespace-pre-line text-text-soft">{station.notes}</p>
      )}
      {station.requiredGear.length > 0 && (
        <div>
          <p className="label-caps mb-1">Required gear</p>
          <ul aria-label={`Required gear for ${station.name}`} className="flex flex-col gap-1">
            {station.requiredGear.map((gear, i) => (
              <li key={i} className="flex items-center gap-2">
                <span className="flex size-7 items-center justify-center text-accent-text">
                  {gear.icon && <GearIcon name={gear.icon} size={20} />}
                </span>
                <span>
                  <span className="font-readout">{gear.quantity} ×</span> {gear.categoryName}
                  {gear.notes && <span className="text-text-soft"> – {gear.notes}</span>}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Panel>
  );
}

/** Empty text means "not given"; anything else must be a number. */
const optionalNumber = (schema: typeof stationFieldsSchema.shape.latitude) =>
  z
    .string()
    .trim()
    .transform((v) => (v === '' ? null : Number(v)))
    .pipe(schema);

// The form keeps numbers people type as text, and times as event-local wall-clock times.
const stationFormSchema = stationFieldsSchema
  .extend({
    number: z
      .string()
      .trim()
      .min(1, { error: 'Enter a number.' })
      .transform(Number)
      .pipe(stationFieldsSchema.shape.number),
    latitude: optionalNumber(stationFieldsSchema.shape.latitude),
    longitude: optionalNumber(stationFieldsSchema.shape.longitude),
  })
  .superRefine(stationRules);
type FormInput = z.input<typeof stationFormSchema>;
export type StationInput = z.output<typeof stationSchema>;

interface StationFormProps {
  station?: Station;
  /** The event's other stations: for the next free number and the current Net Control. */
  stations: Station[];
  timeZone: string;
  /** Default opening time for a new station: the event's first morning. */
  defaultDay: string;
  categories: GearCategory[];
  /** Where the event is, to start the map there (FR-5.12). */
  eventPoint?: LatLon | null;
  onSave: (station: StationInput) => Promise<unknown>;
  onCancel: () => void;
}

/** Add or change a station and its required gear (FR-5.1–5.6, FR-6.1, FR-6.2). */
export function StationForm({
  station,
  stations,
  timeZone,
  defaultDay,
  categories,
  eventPoint = null,
  onSave,
  onCancel,
}: StationFormProps) {
  const mapSource = useMapSource();
  const reverse = usePlaceReverse();
  const [message, setMessage] = useState<string | null>(null);
  const form = useForm<FormInput, unknown, StationInput>({
    resolver: zodResolver(stationFormSchema),
    defaultValues: {
      // New stations get the lowest free number, starting at 00.
      number: String(station?.number ?? nextStationNumber(stations)).padStart(2, '0'),
      name: station?.name ?? '',
      location: station?.location ?? '',
      latitude: station?.latitude?.toString() ?? '',
      longitude: station?.longitude?.toString() ?? '',
      opensAt: station ? utcToZoned(station.opensAt, timeZone) : `${defaultDay}T06:00`,
      closesAt: station ? utcToZoned(station.closesAt, timeZone) : `${defaultDay}T12:00`,
      slots: station?.slots ?? 1,
      notes: station?.notes ?? '',
      isNetControl: station?.isNetControl ?? false,
      isMobile: station?.isMobile ?? false,
      requiredGear:
        station?.requiredGear.map(({ categoryId, quantity, notes }) => ({
          categoryId,
          quantity,
          notes: notes ?? '',
        })) ?? [],
    },
  });
  const gear = useFieldArray({ control: form.control, name: 'requiredGear' });
  const { errors, isSubmitting } = form.formState;
  const title = station ? `Edit ${station.name}` : 'Add station';
  const otherNetControl = stations.find((s) => s.isNetControl && s.id !== station?.id);
  const mobile = useWatch({ control: form.control, name: 'isMobile' });
  const point = pointFrom(
    useWatch({ control: form.control, name: 'latitude' }),
    useWatch({ control: form.control, name: 'longitude' }),
  );
  // The event's other stations, faintly, to place this one among them.
  const others: MapMarker[] = stations.flatMap((s) =>
    s.id !== station?.id && s.latitude !== null && s.longitude !== null
      ? [
          {
            id: s.id,
            kind: 'faint' as const,
            label: String(s.number).padStart(2, '0'),
            title: s.name,
            latitude: s.latitude,
            longitude: s.longitude,
          },
        ]
      : [],
  );
  // A retired category stays available for a station that already lists it.
  const choices = [
    ...categories,
    ...(station?.requiredGear ?? [])
      .filter((g) => !categories.some((c) => c.id === g.categoryId))
      .map((g) => ({ id: g.categoryId, name: `${g.categoryName} (retired)` })),
  ];

  return (
    <Panel variant="item" as="div">
      <form
        noValidate
        aria-label={title}
        className="flex flex-col gap-5"
        onSubmit={form.handleSubmit(async (values) => {
          setMessage(null);
          try {
            await onSave(values);
          } catch (error) {
            setMessage(applyServerErrors(error, form.setError));
          }
        })}
      >
        <h3 className="label-caps">{title}</h3>
        {message && <FormMessage tone="error">{message}</FormMessage>}
        <div className="grid gap-5 sm:grid-cols-[8rem_1fr]">
          <DisplayField
            label="Number"
            inputMode="numeric"
            readout
            error={errors.number?.message}
            {...form.register('number')}
          />
          <DisplayField label="Name" error={errors.name?.message} {...form.register('name')} />
        </div>
        <div className="grid gap-5 sm:grid-cols-2">
          <DisplayField
            label="Opens"
            type="datetime-local"
            hint="Event time."
            error={errors.opensAt?.message}
            {...form.register('opensAt')}
          />
          <DisplayField
            label="Closes"
            type="datetime-local"
            hint="Event time."
            error={errors.closesAt?.message}
            {...form.register('closesAt')}
          />
        </div>
        <Controller
          control={form.control}
          name="isNetControl"
          render={({ field }) => (
            <div className="flex flex-col gap-1">
              <LedSwitch
                label="Net Control: this station coordinates the event’s communications"
                checked={field.value}
                onChange={field.onChange}
              />
              {otherNetControl && field.value && (
                <p className="text-sm text-text-soft" role="status">
                  This replaces {otherNetControl.name} as Net Control.
                </p>
              )}
            </div>
          )}
        />
        <Controller
          control={form.control}
          name="slots"
          render={({ field }) => (
            <Stepper
              label="Operator slots"
              value={field.value}
              onChange={field.onChange}
              min={1}
              max={50}
              decreaseLabel="One fewer slot"
              increaseLabel="One more slot"
            />
          )}
        />
        <Controller
          control={form.control}
          name="isMobile"
          render={({ field }) => (
            <LedSwitch
              label="Mobile: moves along the course, e.g. a sag vehicle, sweep or shadow"
              checked={field.value ?? false}
              onChange={(on) => {
                field.onChange(on);
                // FR-5.11: a mobile station has a route or area, not a fixed point.
                if (on) {
                  form.setValue('latitude', '');
                  form.setValue('longitude', '');
                }
              }}
            />
          )}
        />
        <DisplayField
          label={mobile ? 'Route or area (optional)' : 'Location (optional)'}
          hint={
            mobile
              ? 'Where it goes, e.g. “Follows the last riders over the whole course”.'
              : 'How to find it, e.g. “Mile 18, end of forest road 42”.'
          }
          error={errors.location?.message}
          {...form.register('location')}
        />
        {!mobile && (
          <div className="grid gap-5 sm:grid-cols-2">
            <DisplayField
              label="Latitude (optional)"
              inputMode="decimal"
              hint="Decimal degrees, e.g. 39.5501."
              error={errors.latitude?.message}
              {...form.register('latitude')}
            />
            <DisplayField
              label="Longitude (optional)"
              inputMode="decimal"
              hint="E.g. -105.7821."
              error={errors.longitude?.message}
              {...form.register('longitude')}
            />
          </div>
        )}
        {!mobile && (
          <MapPointPicker
            source={mapSource}
            value={point}
            label="Map for the station’s place"
            hint="Click or tap the map, or drag the marker, to set the station’s point. Find its address to fill in the location."
            context={others}
            start={eventPoint}
            onChange={(p) => {
              form.setValue('latitude', coordinateText(p.latitude), { shouldDirty: true });
              form.setValue('longitude', coordinateText(p.longitude), { shouldDirty: true });
            }}
            findAddress={(p) => reverse.mutateAsync(p)}
            onUseAddress={(place) =>
              form.setValue('location', place.label.slice(0, 300), { shouldDirty: true })
            }
          />
        )}
        <TextAreaField
          label="Notes (optional)"
          hint="Access directions, power, shelter."
          error={errors.notes?.message}
          {...form.register('notes')}
        />
        <fieldset className="flex flex-col gap-3">
          <legend className="label-caps mb-1">Required gear (optional)</legend>
          {gear.fields.length === 0 && (
            <p className="text-sm text-text-soft">No gear required at this station.</p>
          )}
          {gear.fields.map((field, i) => (
            <div
              key={field.id}
              role="group"
              aria-label={`Required gear ${i + 1}`}
              className="grid items-end gap-3 border-b border-line pb-3 sm:grid-cols-[1fr_6rem_1fr_auto]"
            >
              <Select
                label="Category"
                error={errors.requiredGear?.[i]?.categoryId?.message}
                options={[
                  { value: '', label: 'Choose a category' },
                  ...choices.map((c) => ({ value: c.id, label: c.name })),
                ]}
                {...form.register(`requiredGear.${i}.categoryId`)}
              />
              <DisplayField
                label="Quantity"
                type="number"
                min={1}
                max={99}
                error={errors.requiredGear?.[i]?.quantity?.message}
                {...form.register(`requiredGear.${i}.quantity`, { valueAsNumber: true })}
              />
              <DisplayField
                label="Notes (optional)"
                error={errors.requiredGear?.[i]?.notes?.message}
                {...form.register(`requiredGear.${i}.notes`)}
              />
              <Button variant="danger" onClick={() => gear.remove(i)}>
                Remove <span className="sr-only">required gear {i + 1}</span>
              </Button>
            </div>
          ))}
          <div>
            <Button
              variant="secondary"
              onClick={() => gear.append({ categoryId: '', quantity: 1, notes: '' })}
            >
              Add required gear
            </Button>
          </div>
        </fieldset>
        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={isSubmitting}>
            {station ? 'Save station' : 'Add station'}
          </Button>
          <Button variant="secondary" onClick={onCancel}>
            Cancel
          </Button>
        </div>
      </form>
    </Panel>
  );
}
