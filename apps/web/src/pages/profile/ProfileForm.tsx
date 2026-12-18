import { zodResolver } from '@hookform/resolvers/zod';
import { adminProfileUpdateSchema, US_LICENSE_CLASSES, type Profile } from '@hamcomms/shared';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import type { z } from 'zod';
import {
  Button,
  CallsignInput,
  DisplayField,
  FormMessage,
  LedSwitch,
  Select,
  TextAreaField,
} from '../../components/ui/index.ts';
import { applyServerErrors } from '../../lib/auth.ts';
import type { ProfileChanges } from '../../lib/profile.ts';

type FormInput = z.input<typeof adminProfileUpdateSchema>;
type FormOutput = z.output<typeof adminProfileUpdateSchema>;

const OTHER_LICENSE = '__other__';
const isUsClass = (value: string | null | undefined) =>
  (US_LICENSE_CLASSES as readonly string[]).includes(value ?? '');

/** Explains who sees contact details when sharing is on (FR-7.8). */
export const GROUP_SHARING_HELP =
  'If on, the other members of the groups you belong to can see your phone number and email address. Off, they see only your name and callsign.';

export const CONTACT_SHARING_HELP =
  "If on, operators assigned to the same event as you, and that event's Event Organizers, can see your phone number and email address. Administrators and your event's Coordinators can always see them.";

interface ProfileFormProps {
  profile: Profile;
  tshirtSizes: string[];
  onSave: (changes: ProfileChanges) => Promise<unknown>;
  /** Administrators editing someone else can change the sign-in email (FR-7.6). */
  allowEmail?: boolean;
}

/** Profile details (FR-7.1–7.4, FR-7.9). Event Organizers see only name and phone (FR-1.8). */
export function ProfileForm({
  profile,
  tshirtSizes,
  onSave,
  allowEmail = false,
}: ProfileFormProps) {
  const isOperator = profile.kind === 'operator';
  const [result, setResult] = useState<{ tone: 'error' | 'success'; text: string } | null>(null);
  const [licenseChoice, setLicenseChoice] = useState(() =>
    isUsClass(profile.licenseClass)
      ? profile.licenseClass!
      : profile.licenseClass
        ? OTHER_LICENSE
        : '',
  );
  const form = useForm<FormInput, unknown, FormOutput>({
    resolver: zodResolver(adminProfileUpdateSchema),
    defaultValues: {
      email: profile.email,
      fullName: profile.fullName,
      callsign: profile.callsign ?? undefined,
      mobilePhone: profile.mobilePhone ?? '',
      secondaryPhone: profile.secondaryPhone ?? '',
      mailingAddress: profile.mailingAddress ?? '',
      tshirtSize: profile.tshirtSize ?? '',
      licenseClass: profile.licenseClass ?? '',
      emergencyContactName: profile.emergencyContactName ?? '',
      emergencyContactPhone: profile.emergencyContactPhone ?? '',
      contactSharing: profile.contactSharing,
      groupContactSharing: profile.groupContactSharing,
    },
  });
  const { errors, isSubmitting } = form.formState;

  const submit = form.handleSubmit(async (values) => {
    setResult(null);
    const { email, ...rest } = values;
    const changes: ProfileChanges = allowEmail ? { ...rest, email } : rest;
    try {
      await onSave(changes);
      setResult({ tone: 'success', text: 'Profile saved.' });
    } catch (error) {
      setResult({ tone: 'error', text: applyServerErrors(error, form.setError) });
    }
  });

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-8">
      {result && <FormMessage tone={result.tone}>{result.text}</FormMessage>}

      <fieldset className="flex flex-col gap-5">
        <legend className="label-caps mb-4">Contact details</legend>
        {allowEmail ? (
          <DisplayField
            label="Email (sign-in)"
            type="email"
            error={errors.email?.message}
            {...form.register('email')}
          />
        ) : (
          <DisplayField
            label="Email (sign-in)"
            value={profile.email}
            readOnly
            hint="Ask an Administrator to change your sign-in email."
          />
        )}
        <DisplayField
          label="Full name"
          autoComplete="name"
          error={errors.fullName?.message}
          {...form.register('fullName')}
        />
        {isOperator && (
          <CallsignInput
            label="Callsign"
            hint={
              <>
                {profile.previousCallsigns.length > 0 && (
                  <>Formerly {profile.previousCallsigns.join(', ')}. </>
                )}
                A change is recorded and emailed to the account’s address; U.S. callsigns are
                checked against the FCC’s licence data.
              </>
            }
            error={errors.callsign?.message}
            {...form.register('callsign')}
          />
        )}
        <DisplayField
          label="Mobile phone"
          type="tel"
          autoComplete="tel"
          error={errors.mobilePhone?.message}
          {...form.register('mobilePhone')}
        />
        {isOperator && (
          <>
            <DisplayField
              label="Other phone (optional)"
              type="tel"
              error={errors.secondaryPhone?.message}
              {...form.register('secondaryPhone')}
            />
            <TextAreaField
              label="Mailing address (optional)"
              autoComplete="street-address"
              error={errors.mailingAddress?.message}
              {...form.register('mailingAddress')}
            />
            <div className="flex flex-col gap-2">
              <Controller
                control={form.control}
                name="contactSharing"
                render={({ field }) => (
                  <LedSwitch
                    label="Share my phone and email with my event team"
                    checked={field.value ?? false}
                    onChange={field.onChange}
                  />
                )}
              />
              <p className="text-sm text-text-soft">{CONTACT_SHARING_HELP}</p>
            </div>
            <div className="flex flex-col gap-2">
              <Controller
                control={form.control}
                name="groupContactSharing"
                render={({ field }) => (
                  <LedSwitch
                    label="Share my phone and email with the members of my groups"
                    checked={field.value ?? false}
                    onChange={field.onChange}
                  />
                )}
              />
              <p className="text-sm text-text-soft">{GROUP_SHARING_HELP}</p>
            </div>
          </>
        )}
      </fieldset>

      {isOperator && (
        <fieldset className="flex flex-col gap-5">
          <legend className="label-caps mb-4">Operator details</legend>
          <Select
            label="T-shirt size"
            error={errors.tshirtSize?.message}
            options={[
              { value: '', label: 'Not set' },
              ...tshirtSizes.map((s) => ({ value: s, label: s })),
            ]}
            {...form.register('tshirtSize')}
          />
          <Select
            label="License class (optional)"
            value={licenseChoice}
            onChange={(e) => {
              const choice = e.target.value;
              setLicenseChoice(choice);
              // A U.S. class is stored as its name; "Other" keeps whatever is typed below.
              if (choice !== OTHER_LICENSE)
                form.setValue('licenseClass', choice, { shouldDirty: true });
              else if (isUsClass(form.getValues('licenseClass'))) form.setValue('licenseClass', '');
            }}
            options={[
              { value: '', label: 'Not set' },
              ...US_LICENSE_CLASSES.map((c) => ({ value: c, label: c })),
              { value: OTHER_LICENSE, label: 'Other (non-U.S.)' },
            ]}
          />
          {licenseChoice === OTHER_LICENSE && (
            <DisplayField
              label="License class (other)"
              hint="As shown on your license, e.g. “Foundation” or “HAREC”."
              error={errors.licenseClass?.message}
              {...form.register('licenseClass')}
            />
          )}
          <DisplayField
            label="Emergency contact name (optional)"
            error={errors.emergencyContactName?.message}
            {...form.register('emergencyContactName')}
          />
          <DisplayField
            label="Emergency contact phone (optional)"
            type="tel"
            error={errors.emergencyContactPhone?.message}
            {...form.register('emergencyContactPhone')}
          />
        </fieldset>
      )}

      <div>
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting ? 'Saving…' : 'Save profile'}
        </Button>
      </div>
    </form>
  );
}
