import { zodResolver } from '@hookform/resolvers/zod';
import {
  CTCSS_TONES,
  describeTone,
  FREQUENCY_KIND_LABELS,
  FREQUENCY_KINDS,
  FREQUENCY_MODE_LABELS,
  FREQUENCY_MODES,
  FREQUENCY_PRIORITIES,
  FREQUENCY_PRIORITY_LABELS,
  formatMhz,
  formatOffset,
  mhzToHz,
  eventFrequencySchema,
  TONE_MODE_LABELS,
  TONE_MODES,
  type FrequencyPriority,
  type EventFrequency,
  type EventFrequencyBody,
  type EventFrequencyInput,
} from '@hamcomms/shared';
import { useState, type ReactNode } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import {
  Button,
  DisplayField,
  FormMessage,
  Panel,
  Select,
  TextAreaField,
} from '../../components/ui/index.ts';
import { applyServerErrors } from '../../lib/auth.ts';

type FormInput = EventFrequencyBody;

const PRIORITY_STYLES: Record<FrequencyPriority, string> = {
  primary: 'bg-accent text-on-accent',
  secondary: 'border border-accent-text text-accent-text',
  backup: 'border border-dashed border-accent-text text-accent-text',
  other: 'border border-label text-label',
};

export function PriorityTag({ priority }: { priority: FrequencyPriority }) {
  return (
    <span
      className={`inline-flex items-center rounded-[2px] px-2 py-0.5 font-readout text-sm whitespace-nowrap uppercase ${PRIORITY_STYLES[priority]}`}
    >
      {FREQUENCY_PRIORITY_LABELS[priority]}
    </span>
  );
}

/** One frequency: priority, name, the frequency and how to set up a radio for it (FR-4.12). */
export function FrequencyCard({
  frequency: f,
  actions,
}: {
  frequency: EventFrequency;
  actions?: ReactNode;
}) {
  const tone = describeTone(f);
  const settings = [
    FREQUENCY_KIND_LABELS[f.kind],
    FREQUENCY_MODE_LABELS[f.mode],
    tone,
    f.callsign,
  ].filter(Boolean);
  const title = f.name ?? `${formatMhz(f.frequencyHz)} MHz`;
  return (
    <Panel variant="item" as="li" className="gap-2">
      <div className="flex flex-wrap items-start gap-3">
        <div className="flex min-w-48 flex-1 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <PriorityTag priority={f.priority} />
            <h3 className="font-display text-lg font-bold tracking-[0.04em] uppercase">{title}</h3>
          </div>
          <p className="readout-glow font-readout text-[28px] leading-tight text-accent-text">
            {formatMhz(f.frequencyHz)} <span className="text-base">MHz</span>
          </p>
          {f.offsetHz !== null && (
            <p className="font-readout text-text">
              Offset {formatOffset(f.offsetHz)} MHz · transmit on{' '}
              {formatMhz(f.frequencyHz + f.offsetHz)}
            </p>
          )}
          <p className="label-caps">{settings.join(' · ')}</p>
        </div>
        {actions && <div className="flex gap-2 sm:ml-auto">{actions}</div>}
      </div>
      {f.notes && <p className="whitespace-pre-line text-text-soft">{f.notes}</p>}
    </Panel>
  );
}

const nullIfEmpty = (v: unknown) => (v === '' ? null : v);

interface FrequencyFormProps {
  frequency?: EventFrequency;
  /** Gets the form's values once they pass validation, as the API accepts them. */
  onSave: (input: EventFrequencyBody) => Promise<unknown>;
  onCancel: () => void;
}

/** Add or change a frequency (FR-4.12). Frequencies are entered in MHz. */
export function FrequencyForm({ frequency: f, onSave, onCancel }: FrequencyFormProps) {
  const [message, setMessage] = useState<string | null>(null);
  const form = useForm<FormInput, unknown, EventFrequencyInput>({
    resolver: zodResolver(eventFrequencySchema),
    defaultValues: {
      name: f?.name ?? '',
      priority: f?.priority ?? 'primary',
      kind: f?.kind ?? 'simplex',
      mode: f?.mode ?? 'fm',
      frequency: f ? formatMhz(f.frequencyHz) : '',
      offset: f?.offsetHz ? formatOffset(f.offsetHz).replace('−', '-') : '',
      toneMode: f?.toneMode ?? 'none',
      ctcss: f?.ctcss ?? null,
      dcsCode: f?.dcsCode ?? '',
      callsign: f?.callsign ?? '',
      notes: f?.notes ?? '',
    },
  });
  const { errors, isSubmitting } = form.formState;
  const kind = useWatch({ control: form.control, name: 'kind' });
  const toneMode = useWatch({ control: form.control, name: 'toneMode' });
  const frequencyText = useWatch({ control: form.control, name: 'frequency' });
  const offsetText = useWatch({ control: form.control, name: 'offset' });
  const repeater = kind === 'repeater';
  const output = mhzToHz(String(frequencyText ?? ''));
  const offset = mhzToHz(String(offsetText ?? ''), true);
  const input = output !== null && offset ? output + offset : null;

  return (
    <Panel variant="item" as="div">
      <form
        noValidate
        aria-label={f ? `Change ${f.name ?? 'frequency'}` : 'Add a frequency'}
        className="flex flex-col gap-5"
        onSubmit={form.handleSubmit(async () => {
          setMessage(null);
          try {
            await onSave(form.getValues());
          } catch (error) {
            setMessage(applyServerErrors(error, form.setError));
          }
        })}
      >
        {message && <FormMessage tone="error">{message}</FormMessage>}
        <div className="grid gap-5 sm:grid-cols-2">
          <Select
            label="Priority"
            options={FREQUENCY_PRIORITIES.map((p) => ({
              value: p,
              label: FREQUENCY_PRIORITY_LABELS[p],
            }))}
            error={errors.priority?.message}
            {...form.register('priority')}
          />
          <DisplayField
            label="Name or use (optional)"
            hint="For example: Course net, Medical, Logistics."
            error={errors.name?.message}
            {...form.register('name')}
          />
        </div>

        <fieldset className="flex flex-col gap-2">
          <legend className="label-caps mb-2">Type</legend>
          <div className="flex flex-wrap gap-2">
            {FREQUENCY_KINDS.map((value) => (
              <label
                key={value}
                className="focus-within:focus-ring flex h-11 cursor-pointer items-center gap-2 rounded border border-key-border bg-key px-4 has-checked:border-accent-fill has-checked:bg-lcd has-checked:text-accent-text"
              >
                <input
                  type="radio"
                  value={value}
                  className="size-4 accent-[var(--ro-accent-fill)]"
                  {...form.register('kind')}
                />
                {FREQUENCY_KIND_LABELS[value]}
              </label>
            ))}
          </div>
        </fieldset>

        <div className="grid gap-5 sm:grid-cols-2">
          <DisplayField
            label={repeater ? 'Output frequency (MHz)' : 'Frequency (MHz)'}
            hint={repeater ? 'What operators listen on, e.g. 147.240.' : 'For example, 146.520.'}
            inputMode="decimal"
            autoComplete="off"
            readout
            error={errors.frequency?.message}
            {...form.register('frequency')}
          />
          {repeater && (
            <DisplayField
              label="Offset (MHz)"
              hint={
                input !== null && input > 0
                  ? `Operators transmit on ${formatMhz(input)} MHz.`
                  : 'The shift, e.g. +0.600 or -5.000; any split works.'
              }
              inputMode="text"
              autoComplete="off"
              readout
              error={errors.offset?.message}
              {...form.register('offset')}
            />
          )}
        </div>

        <div className="grid gap-5 sm:grid-cols-2">
          <Select
            label="Mode"
            options={FREQUENCY_MODES.map((m) => ({ value: m, label: FREQUENCY_MODE_LABELS[m] }))}
            error={errors.mode?.message}
            {...form.register('mode')}
          />
          <Select
            label="Tone"
            options={TONE_MODES.map((t) => ({ value: t, label: TONE_MODE_LABELS[t] }))}
            error={errors.toneMode?.message}
            {...form.register('toneMode')}
          />
          {(toneMode === 'tone' || toneMode === 'tsql') && (
            <Select
              label="CTCSS (PL) tone, Hz"
              options={[
                { value: '', label: 'Choose a tone' },
                ...CTCSS_TONES.map((t) => ({ value: t, label: t })),
              ]}
              error={errors.ctcss?.message}
              {...form.register('ctcss', { setValueAs: nullIfEmpty })}
            />
          )}
          {toneMode === 'dcs' && (
            <DisplayField
              label="DCS code"
              hint="Three digits, with N or I for polarity if needed, e.g. 023N."
              autoComplete="off"
              readout
              error={errors.dcsCode?.message}
              {...form.register('dcsCode')}
            />
          )}
          {repeater && (
            <DisplayField
              label="Repeater callsign (optional)"
              autoComplete="off"
              readout
              className="uppercase"
              error={errors.callsign?.message}
              {...form.register('callsign')}
            />
          )}
        </div>

        <TextAreaField
          label="Notes for operators (optional)"
          hint="Anything else: talkgroup or color code, linking, coverage, when it's in use."
          error={errors.notes?.message}
          {...form.register('notes')}
        />

        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={isSubmitting}>
            {f ? 'Save frequency' : 'Add frequency'}
          </Button>
          <Button variant="secondary" onClick={onCancel}>
            Cancel
          </Button>
        </div>
      </form>
    </Panel>
  );
}
