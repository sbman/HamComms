import { zodResolver } from '@hookform/resolvers/zod';
import {
  clubApplicationSchema,
  GROUP_JOIN_POLICIES,
  GROUP_JOIN_POLICY_LABELS,
  groupSchema,
  type ClubApplicationInput,
  type GroupDetail,
  type GroupInput,
} from '@hamcomms/shared';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import type { z } from 'zod';
import { Button, DisplayField, FormMessage, TextAreaField } from '../../components/ui/index.ts';
import { applyServerErrors } from '../../lib/auth.ts';

type GroupFormInput = z.input<typeof groupSchema>;

/** A group's details (FR-17.1): for starting a team, or for its Group Managers to edit. */
export function GroupForm({
  group,
  submitLabel,
  onSave,
  onCancel,
}: {
  group?: GroupDetail;
  submitLabel: string;
  onSave: (input: GroupInput) => Promise<unknown>;
  onCancel?: () => void;
}) {
  const [message, setMessage] = useState<string | null>(null);
  const form = useForm<GroupFormInput, unknown, GroupInput>({
    resolver: zodResolver(groupSchema),
    defaultValues: {
      name: group?.name ?? '',
      description: group?.description ?? '',
      countryCode: group?.countryCode ?? '',
      regionName: group?.regionName ?? '',
      county: group?.county ?? '',
      website: group?.website ?? '',
      contactEmail: group?.contactEmail ?? '',
      joinPolicy: group?.joinPolicy ?? 'approval',
    },
  });
  const { errors, isSubmitting } = form.formState;
  const club = group?.kind === 'club';

  return (
    <form
      noValidate
      aria-label="Group details"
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
      <DisplayField
        label="Name"
        readOnly={club}
        hint={
          club
            ? 'A verified club’s name changes only with an Administrator’s approval: apply for the change below.'
            : undefined
        }
        error={errors.name?.message}
        {...form.register('name')}
      />
      <TextAreaField
        label="Description"
        hint="What the group does and who it’s for."
        rows={4}
        error={errors.description?.message}
        {...form.register('description')}
      />
      <fieldset className="flex flex-col gap-4">
        <legend className="label-caps mb-1">Region</legend>
        <div className="grid gap-5 sm:grid-cols-[8rem_1fr_1fr]">
          <DisplayField
            label="Country code"
            hint="E.g. US."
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
            label="County or district"
            error={errors.county?.message}
            {...form.register('county')}
          />
        </div>
      </fieldset>
      <DisplayField
        label="Website (optional)"
        type="url"
        error={errors.website?.message}
        {...form.register('website')}
      />
      <DisplayField
        label="Contact email (optional)"
        type="email"
        error={errors.contactEmail?.message}
        {...form.register('contactEmail')}
      />
      <fieldset className="flex flex-col gap-2">
        <legend className="label-caps mb-1">Joining</legend>
        {GROUP_JOIN_POLICIES.map((policy) => (
          <label key={policy} className="flex min-h-11 items-center gap-3">
            <input
              type="radio"
              value={policy}
              className="size-5 accent-[var(--ro-accent-fill)]"
              {...form.register('joinPolicy')}
            />
            {GROUP_JOIN_POLICY_LABELS[policy]}
          </label>
        ))}
      </fieldset>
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

type ClubFormInput = z.input<typeof clubApplicationSchema>;

/**
 * Applying to be a verified club, or to change a club's name or callsign
 * (FR-17.16, FR-17.20). An Administrator checks it with the representative.
 */
export function ClubApplicationForm({
  group,
  submitLabel,
  onSave,
}: {
  group?: GroupDetail;
  submitLabel: string;
  onSave: (input: ClubApplicationInput) => Promise<unknown>;
}) {
  const [message, setMessage] = useState<string | null>(null);
  const form = useForm<ClubFormInput, unknown, ClubApplicationInput>({
    resolver: zodResolver(clubApplicationSchema),
    defaultValues: {
      clubName: group?.name ?? '',
      clubCallsign: group?.clubCallsign ?? '',
      website: group?.website ?? '',
      countryCode: group?.countryCode ?? '',
      regionName: group?.regionName ?? '',
      county: group?.county ?? '',
      representativeName: '',
      representativeRole: '',
      representativeEmail: '',
      representativePhone: '',
      note: '',
    },
  });
  const { errors, isSubmitting } = form.formState;

  return (
    <form
      noValidate
      aria-label="Club application"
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
      <DisplayField
        label="Club name"
        error={errors.clubName?.message}
        {...form.register('clubName')}
      />
      <DisplayField
        label="Club callsign (optional)"
        readout
        autoCapitalize="characters"
        error={errors.clubCallsign?.message}
        {...form.register('clubCallsign')}
      />
      <DisplayField
        label="Club website (optional)"
        type="url"
        hint="An Administrator uses public sources like this to contact the club."
        error={errors.website?.message}
        {...form.register('website')}
      />
      <div className="grid gap-5 sm:grid-cols-[8rem_1fr_1fr]">
        <DisplayField
          label="Country code"
          maxLength={2}
          error={errors.countryCode?.message}
          {...form.register('countryCode')}
        />
        <DisplayField
          label="Region"
          error={errors.regionName?.message}
          {...form.register('regionName')}
        />
        <DisplayField
          label="County or district"
          error={errors.county?.message}
          {...form.register('county')}
        />
      </div>
      <fieldset className="flex flex-col gap-4">
        <legend className="label-caps mb-1">The club’s representative</legend>
        <p className="text-sm text-text-soft">
          The person responsible for representing the club, such as its president or secretary. An
          Administrator will confirm with them that the club is involved before approving.
        </p>
        <DisplayField
          label="Name"
          error={errors.representativeName?.message}
          {...form.register('representativeName')}
        />
        <DisplayField
          label="Role in the club"
          hint="E.g. president or secretary."
          error={errors.representativeRole?.message}
          {...form.register('representativeRole')}
        />
        <DisplayField
          label="Email (optional)"
          type="email"
          error={errors.representativeEmail?.message}
          {...form.register('representativeEmail')}
        />
        <DisplayField
          label="Phone (optional)"
          type="tel"
          error={errors.representativePhone?.message}
          {...form.register('representativePhone')}
        />
      </fieldset>
      <TextAreaField
        label="Note for the Administrators (optional)"
        rows={3}
        error={errors.note?.message}
        {...form.register('note')}
      />
      <div>
        <Button type="submit" disabled={isSubmitting}>
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}
