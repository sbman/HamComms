import { zodResolver } from '@hookform/resolvers/zod';
import {
  GEAR_BAND_LABELS,
  GEAR_BANDS,
  GEAR_MODE_LABELS,
  GEAR_MODES,
  gearItemName,
  gearItemSchema,
  type GearCategory,
  type GearItem,
} from '@hamcomms/shared';
import { useState, type ReactNode } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';
import {
  Button,
  DisplayField,
  FormMessage,
  GearIcon,
  Panel,
  Select,
  Stepper,
  TextAreaField,
  ToggleChip,
} from '../../components/ui/index.ts';
import { applyServerErrors } from '../../lib/auth.ts';
import type { GearInput } from '../../lib/profile.ts';

/** One gear item: icon, description, category, quantity and capabilities (FR-8.2, FR-8.3). */
export function GearCard({ item, actions }: { item: GearItem; actions?: ReactNode }) {
  const details = [
    [...item.bandCodes.map((b) => GEAR_BAND_LABELS[b]), item.otherBands]
      .filter(Boolean)
      .join(', ') || null,
    item.modes.map((m) => GEAR_MODE_LABELS[m]).join(', ') || null,
    item.powerWatts !== null ? `${item.powerWatts} W` : null,
  ].filter(Boolean);
  return (
    <Panel variant="item" as="li">
      <div className="flex flex-wrap items-start gap-4">
        <span className="flex size-12 shrink-0 items-center justify-center text-accent-text">
          {item.icon ? <GearIcon name={item.icon} size={36} /> : null}
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-lg font-semibold">
            {gearItemName(item)}
            {item.quantity > 1 && (
              <span className="font-readout text-accent-text"> ×{item.quantity}</span>
            )}
          </p>
          {item.description && <p className="label-caps">{item.categoryName}</p>}
          {details.length > 0 && (
            <p className="mt-1 font-readout text-sm text-text">{details.join(' · ')}</p>
          )}
          {item.notes && (
            <p className="mt-1 text-sm whitespace-pre-line text-text-soft">{item.notes}</p>
          )}
        </div>
        {actions && <div className="flex gap-2">{actions}</div>}
      </div>
    </Panel>
  );
}

const BAND_GROUPS = [...new Set(GEAR_BANDS.map((b) => b.group))];

// The form keeps power as text, so an empty field means "not given".
const gearFormSchema = gearItemSchema.extend({
  powerWatts: z
    .string()
    .trim()
    .transform((v) => (v === '' ? null : Number(v)))
    .pipe(gearItemSchema.shape.powerWatts),
});
type FormInput = z.input<typeof gearFormSchema>;

interface GearFormProps {
  categories: GearCategory[];
  item?: GearItem;
  onSave: (item: GearInput) => Promise<unknown>;
  onCancel: () => void;
}

/** Add or change a gear item (FR-8.4). */
export function GearForm({ categories, item, onSave, onCancel }: GearFormProps) {
  const [message, setMessage] = useState<string | null>(null);
  // A retired category stays available for the item that already uses it.
  const choices =
    item && !categories.some((c) => c.id === item.categoryId)
      ? [
          ...categories,
          {
            id: item.categoryId,
            name: `${item.categoryName} (retired)`,
            icon: item.icon,
            isRadio: item.isRadio,
            sortOrder: 0,
            archived: true,
          },
        ]
      : categories;
  const form = useForm<FormInput, unknown, GearInput>({
    resolver: zodResolver(gearFormSchema),
    defaultValues: {
      categoryId: item?.categoryId ?? '',
      description: item?.description ?? '',
      quantity: item?.quantity ?? 1,
      notes: item?.notes ?? '',
      bandCodes: item?.bandCodes ?? [],
      otherBands: item?.otherBands ?? '',
      modes: item?.modes ?? [],
      powerWatts: item?.powerWatts?.toString() ?? '',
    },
  });
  const { errors, isSubmitting } = form.formState;
  // Bands, modes and power apply to radios only (FR-8.3).
  const categoryId = useWatch({ control: form.control, name: 'categoryId' });
  const isRadio = choices.find((c) => c.id === categoryId)?.isRadio ?? false;

  return (
    <form
      noValidate
      onSubmit={form.handleSubmit(async (values) => {
        setMessage(null);
        try {
          await onSave(
            isRadio
              ? values
              : { ...values, bandCodes: [], otherBands: null, modes: [], powerWatts: null },
          );
        } catch (error) {
          setMessage(applyServerErrors(error, form.setError));
        }
      })}
      className="flex flex-col gap-5"
      aria-label={item ? `Edit ${gearItemName(item)}` : 'Add gear'}
    >
      <h3 className="label-caps">{item ? 'Edit gear' : 'Add gear'}</h3>
      {message && <FormMessage tone="error">{message}</FormMessage>}
      <Select
        label="Category"
        error={errors.categoryId?.message}
        options={[
          { value: '', label: 'Choose a category' },
          ...choices.map((c) => ({ value: c.id, label: c.name })),
        ]}
        {...form.register('categoryId')}
      />
      <DisplayField
        label="Description (optional)"
        hint="Make and model, e.g. “Dual-band mobile, 50 W”."
        error={errors.description?.message}
        {...form.register('description')}
      />
      <Controller
        control={form.control}
        name="quantity"
        render={({ field }) => (
          <Stepper
            label="Quantity"
            value={field.value}
            onChange={field.onChange}
            min={1}
            max={99}
            decreaseLabel="One fewer"
            increaseLabel="One more"
          />
        )}
      />
      {isRadio && (
        <fieldset className="flex flex-col gap-4">
          <legend className="label-caps mb-1">Radio capabilities (optional)</legend>
          <Controller
            control={form.control}
            name="bandCodes"
            render={({ field }) => (
              <div className="flex flex-col gap-3">
                {BAND_GROUPS.map((group) => (
                  <div key={group} role="group" aria-label={`${group} bands`}>
                    <p className="label-caps mb-2" aria-hidden="true">
                      {group}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {GEAR_BANDS.filter((b) => b.group === group).map((band) => (
                        <ToggleChip
                          key={band.code}
                          pressed={field.value.includes(band.code)}
                          onChange={(on) =>
                            field.onChange(
                              on
                                ? [...field.value, band.code]
                                : field.value.filter((b) => b !== band.code),
                            )
                          }
                        >
                          {band.label}
                        </ToggleChip>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          />
          <DisplayField
            label="Other bands or frequencies"
            hint="Anything not listed above, e.g. “220 MHz” or “Marine VHF”."
            error={errors.otherBands?.message}
            {...form.register('otherBands')}
          />
          <Controller
            control={form.control}
            name="modes"
            render={({ field }) => (
              <div role="group" aria-label="Modes">
                <p className="label-caps mb-2" aria-hidden="true">
                  Modes
                </p>
                <div className="flex flex-wrap gap-2">
                  {GEAR_MODES.map((mode) => (
                    <ToggleChip
                      key={mode}
                      pressed={field.value.includes(mode)}
                      onChange={(on) =>
                        field.onChange(
                          on ? [...field.value, mode] : field.value.filter((m) => m !== mode),
                        )
                      }
                    >
                      {GEAR_MODE_LABELS[mode]}
                    </ToggleChip>
                  ))}
                </div>
              </div>
            )}
          />
          <DisplayField
            label="Power output (watts)"
            inputMode="numeric"
            error={errors.powerWatts?.message}
            {...form.register('powerWatts')}
          />
        </fieldset>
      )}
      <TextAreaField
        label="Notes (optional)"
        error={errors.notes?.message}
        {...form.register('notes')}
      />
      <div className="flex flex-wrap gap-3">
        <Button type="submit" disabled={isSubmitting}>
          {item ? 'Save changes' : 'Add to my gear'}
        </Button>
        <Button variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
