import { zodResolver } from '@hookform/resolvers/zod';
import { settingsSchema, type OrganizationSettingsView } from '@hamcomms/shared';
import { useRef, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import type { z } from 'zod';
import {
  Button,
  DisplayField,
  ErrorState,
  FormMessage,
  LedSwitch,
  LoadingState,
  Panel,
  Select,
} from '../../components/ui/index.ts';
import { useAdminSettings, type SettingsInput } from '../../lib/admin.ts';
import { ApiError } from '../../lib/api.ts';
import { applyServerErrors } from '../../lib/auth.ts';
import { TIME_ZONES } from '../../lib/format.ts';
import { Link } from 'react-router';
import { PageHeader } from '../PageHeader.tsx';

const exportLink =
  'focus-ring inline-flex h-11 items-center rounded border border-accent-text px-4 font-display text-sm tracking-[0.1em] text-accent-text uppercase';

/** Organization settings (NFR-3.5) and data exports (FR-16.1). */
export function SettingsPage() {
  const { settings, save, uploadLogo, removeLogo } = useAdminSettings();
  if (settings.isPending) return <LoadingState />;
  if (settings.isError)
    return (
      <ErrorState message="Couldn't load the settings." onRetry={() => void settings.refetch()} />
    );
  return (
    <>
      <PageHeader title="Settings">
        Settings for the whole organization. Email (SMTP) settings are set in the server’s
        environment. This server runs HamComms{' '}
        <span className="font-readout text-accent-text">{settings.data.version}</span>.
      </PageHeader>
      <div className="flex max-w-3xl flex-col gap-10">
        <SettingsForm initial={settings.data} onSave={(v) => save.mutateAsync(v)} />
        <LogoSection
          hasLogo={settings.data.hasLogo}
          onUpload={(file) => uploadLogo.mutateAsync(file)}
          onRemove={() => removeLogo.mutateAsync()}
        />
        <Panel heading="Data exports">
          <p className="text-text-soft">CSV files, archived records included (FR-16.1).</p>
          <div className="flex flex-wrap gap-3">
            <a className={exportLink} href="/api/v1/admin/export/operators.csv" download>
              Operators CSV
            </a>
            <a className={exportLink} href="/api/v1/admin/export/events.csv" download>
              Events CSV
            </a>
            <a className={exportLink} href="/api/v1/admin/export/assignments.csv" download>
              Assignments CSV
            </a>
          </div>
        </Panel>
      </div>
    </>
  );
}

function SettingsForm({
  initial,
  onSave,
}: {
  initial: OrganizationSettingsView;
  onSave: (values: SettingsInput) => Promise<unknown>;
}) {
  const [message, setMessage] = useState<{ tone: 'error' | 'success'; text: string } | null>(null);
  const [sizes, setSizes] = useState(initial.tshirtSizes.join(', '));
  const form = useForm<SettingsInput, unknown, z.output<typeof settingsSchema>>({
    resolver: zodResolver(settingsSchema),
    defaultValues: {
      organizationName: initial.organizationName,
      defaultTimeZone: initial.defaultTimeZone,
      tshirtSizes: initial.tshirtSizes,
      invitationExpiryDays: initial.invitationExpiryDays,
      sessionInactivityMinutes: initial.sessionInactivityMinutes,
      reportEditDays: initial.reportEditDays,
      eventInvitationsPerWeek: initial.eventInvitationsPerWeek,
      inviteMinAccountDays: initial.inviteMinAccountDays,
      memberInvitationsPerWeek: initial.memberInvitationsPerWeek,
      licenceCheckEnabled: initial.licenceCheckEnabled,
      voucherResponseDays: initial.voucherResponseDays,
      requestRetryDays: initial.requestRetryDays,
      requestRetentionDays: initial.requestRetentionDays,
      archiveAfterMonths: initial.archiveAfterMonths,
      removeAfterYears: initial.removeAfterYears,
      dormantAfterYears: initial.dormantAfterYears,
      auditKeepYears: initial.auditKeepYears,
      retentionNoticeDays: initial.retentionNoticeDays,
      donationUrl: initial.donationUrl ?? '',
      limitDatabaseGb: initial.limitDatabaseGb,
      limitStorageGb: initial.limitStorageGb,
      limitEmailsPerMonth: initial.limitEmailsPerMonth ?? '',
      limitClassAOps: initial.limitClassAOps,
      limitClassBOps: initial.limitClassBOps,
      usageWarnPercent: initial.usageWarnPercent,
    },
  });
  const { errors, isSubmitting } = form.formState;
  return (
    <Panel as="div">
      <form
        noValidate
        aria-label="Organization settings"
        className="flex flex-col gap-5"
        onSubmit={form.handleSubmit(async (values) => {
          setMessage(null);
          try {
            await onSave(values);
            setMessage({ tone: 'success', text: 'Settings saved.' });
          } catch (error) {
            setMessage({ tone: 'error', text: applyServerErrors(error, form.setError) });
          }
        })}
      >
        {message && <FormMessage tone={message.tone}>{message.text}</FormMessage>}
        <DisplayField
          label="Organization name"
          error={errors.organizationName?.message}
          {...form.register('organizationName')}
        />
        <Select
          label="Default time zone for new events"
          options={TIME_ZONES.map((tz) => ({ value: tz, label: tz.replaceAll('_', ' ') }))}
          error={errors.defaultTimeZone?.message}
          {...form.register('defaultTimeZone')}
        />
        <DisplayField
          label="T-shirt sizes"
          hint="Separate sizes with commas, smallest first."
          value={sizes}
          error={errors.tshirtSizes?.message}
          onChange={(e) => {
            setSizes(e.target.value);
            form.setValue(
              'tshirtSizes',
              e.target.value
                .split(',')
                .map((s) => s.trim())
                .filter(Boolean),
            );
          }}
        />
        <div className="grid gap-5 sm:grid-cols-3">
          <DisplayField
            label="Invitations expire after (days)"
            type="number"
            inputMode="numeric"
            error={errors.invitationExpiryDays?.message}
            {...form.register('invitationExpiryDays')}
          />
          <DisplayField
            label="Sign out after inactivity (minutes)"
            type="number"
            inputMode="numeric"
            error={errors.sessionInactivityMinutes?.message}
            {...form.register('sessionInactivityMinutes')}
          />
          <DisplayField
            label="Reports can be edited for (days)"
            type="number"
            inputMode="numeric"
            error={errors.reportEditDays?.message}
            {...form.register('reportEditDays')}
          />
          <DisplayField
            label="Event invitations to new people (per week)"
            type="number"
            inputMode="numeric"
            hint="For each event manager: invitations to people who aren’t members yet."
            error={errors.eventInvitationsPerWeek?.message}
            {...form.register('eventInvitationsPerWeek')}
          />
          <DisplayField
            label="Account age before inviting new people (days)"
            type="number"
            inputMode="numeric"
            hint="Also before vouching for someone (FR-18.6)."
            error={errors.inviteMinAccountDays?.message}
            {...form.register('inviteMinAccountDays')}
          />
        </div>
        <fieldset className="flex flex-col gap-5">
          <legend className="label-caps mb-3">Requests to join (FR-18)</legend>
          <div className="flex flex-col gap-2">
            <Controller
              control={form.control}
              name="licenceCheckEnabled"
              render={({ field }) => (
                <LedSwitch
                  label="Approve U.S. licensees by the licence check"
                  checked={field.value}
                  onChange={field.onChange}
                />
              )}
            />
            <p className="text-sm text-text-soft">
              Requests with an active U.S. licence in the requester’s name are approved without
              review. When off, they are vouched for or reviewed like any other.
            </p>
          </div>
          <div className="grid gap-5 sm:grid-cols-2">
            <DisplayField
              label="Member invitations (per week)"
              type="number"
              inputMode="numeric"
              hint="For each Operator inviting people to HamComms."
              error={errors.memberInvitationsPerWeek?.message}
              {...form.register('memberInvitationsPerWeek')}
            />
            <DisplayField
              label="Days a voucher has to answer"
              type="number"
              inputMode="numeric"
              hint="Then the request goes to review."
              error={errors.voucherResponseDays?.message}
              {...form.register('voucherResponseDays')}
            />
            <DisplayField
              label="Wait before asking again after a decline (days)"
              type="number"
              inputMode="numeric"
              error={errors.requestRetryDays?.message}
              {...form.register('requestRetryDays')}
            />
            <DisplayField
              label="Keep decided requests for (days)"
              type="number"
              inputMode="numeric"
              hint="Then their details are deleted (FR-18.9)."
              error={errors.requestRetentionDays?.message}
              {...form.register('requestRetentionDays')}
            />
          </div>
        </fieldset>
        <fieldset className="flex flex-col gap-5">
          <legend className="label-caps mb-3">Data retention (FR-15.9)</legend>
          <p className="text-sm text-text-soft">
            The periods published in the privacy policy. Nothing is archived, removed or closed
            until an Administrator chooses it in Retention.
          </p>
          <div className="grid gap-5 sm:grid-cols-2">
            <DisplayField
              label="Archive completed and cancelled events after (months)"
              type="number"
              inputMode="numeric"
              hint="Counted from when the event ended."
              error={errors.archiveAfterMonths?.message}
              {...form.register('archiveAfterMonths')}
            />
            <DisplayField
              label="Remove archived events after (years)"
              type="number"
              inputMode="numeric"
              hint="Counted from when the event ended. Operators keep a short history entry."
              error={errors.removeAfterYears?.message}
              {...form.register('removeAfterYears')}
            />
            <DisplayField
              label="Close accounts not signed in to for (years)"
              type="number"
              inputMode="numeric"
              error={errors.dormantAfterYears?.message}
              {...form.register('dormantAfterYears')}
            />
            <DisplayField
              label="Keep audit log entries for (years)"
              type="number"
              inputMode="numeric"
              hint="Removed by the purge-audit command (see the deployment guide)."
              error={errors.auditKeepYears?.message}
              {...form.register('auditKeepYears')}
            />
            <DisplayField
              label="Notice before removal or closing (days)"
              type="number"
              inputMode="numeric"
              hint="Event Administrators and members are emailed this long before."
              error={errors.retentionNoticeDays?.message}
              {...form.register('retentionNoticeDays')}
            />
          </div>
        </fieldset>
        <fieldset className="flex flex-col gap-5">
          <legend className="label-caps mb-3">Usage limits (FR-16.6)</legend>
          <p className="text-sm text-text-soft">
            Your hosting plans’ limits, for the{' '}
            <Link to="/admin/usage" className="focus-ring text-accent-text underline">
              Usage
            </Link>{' '}
            page. Administrators are emailed once a month when a figure passes the warning level.
          </p>
          <div className="grid gap-5 sm:grid-cols-2">
            <DisplayField
              label="Database disk (GB)"
              type="number"
              inputMode="numeric"
              hint="Render Basic-256mb: 15 GB."
              error={errors.limitDatabaseGb?.message}
              {...form.register('limitDatabaseGb')}
            />
            <DisplayField
              label="File storage (GB)"
              type="number"
              inputMode="numeric"
              hint="Uploads and backups together. R2’s free tier: 10 GB."
              error={errors.limitStorageGb?.message}
              {...form.register('limitStorageGb')}
            />
            <DisplayField
              label="Emails per month"
              type="number"
              inputMode="numeric"
              hint="Your email provider’s monthly limit; leave empty for none."
              error={errors.limitEmailsPerMonth?.message}
              {...form.register('limitEmailsPerMonth')}
            />
            <DisplayField
              label="Warning level (%)"
              type="number"
              inputMode="numeric"
              hint="Between 50 and 99."
              error={errors.usageWarnPercent?.message}
              {...form.register('usageWarnPercent')}
            />
            <DisplayField
              label="R2 Class A operations per month"
              type="number"
              inputMode="numeric"
              hint="Writes and lists. Free tier: 1,000,000."
              error={errors.limitClassAOps?.message}
              {...form.register('limitClassAOps')}
            />
            <DisplayField
              label="R2 Class B operations per month"
              type="number"
              inputMode="numeric"
              hint="Reads. Free tier: 10,000,000."
              error={errors.limitClassBOps?.message}
              {...form.register('limitClassBOps')}
            />
          </div>
        </fieldset>
        <fieldset className="flex flex-col gap-5">
          <legend className="label-caps mb-3">Donations (FR-20.7)</legend>
          <DisplayField
            label="PayPal donation link"
            type="url"
            inputMode="url"
            autoComplete="off"
            hint="The address of your PayPal donation page (paypal.com or paypal.me). The About page shows a Donate button when it’s set; leave it empty for none."
            error={errors.donationUrl?.message}
            {...form.register('donationUrl')}
          />
        </fieldset>
        <div>
          <Button type="submit" disabled={isSubmitting}>
            Save settings
          </Button>
        </div>
      </form>
    </Panel>
  );
}

function LogoSection({
  hasLogo,
  onUpload,
  onRemove,
}: {
  hasLogo: boolean;
  onUpload: (file: File) => Promise<unknown>;
  onRemove: () => Promise<unknown>;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState<{ tone: 'error' | 'success'; text: string } | null>(null);
  const [version, setVersion] = useState(0);
  const fail = (e: unknown) =>
    setMessage({
      tone: 'error',
      text: e instanceof ApiError ? e.message : 'The logo could not be saved.',
    });
  return (
    <Panel heading="Logo">
      {message && <FormMessage tone={message.tone}>{message.text}</FormMessage>}
      {hasLogo ? (
        <img
          src={`/api/v1/branding/logo?v=${version}`}
          alt="Current logo"
          className="h-16 w-auto self-start rounded border border-line bg-panel p-1"
        />
      ) : (
        <p className="text-text-soft">No logo yet.</p>
      )}
      <label htmlFor="logo-file" className="label-caps">
        {hasLogo ? 'Replace the logo' : 'Upload a logo'}
      </label>
      <input
        id="logo-file"
        ref={input}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        aria-describedby="logo-hint"
        className="focus-ring text-sm"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (!file) return;
          setMessage(null);
          onUpload(file)
            .then(() => {
              setVersion((v) => v + 1);
              setMessage({ tone: 'success', text: 'Logo saved.' });
            })
            .catch(fail)
            .finally(() => {
              if (input.current) input.current.value = '';
            });
        }}
      />
      <p id="logo-hint" className="text-sm text-text-soft">
        PNG, JPEG or WebP, up to 1 MB. Shown in the page header and on the sign-in page.
      </p>
      {hasLogo && (
        <div>
          <Button
            variant="danger"
            onClick={() => {
              if (window.confirm('Remove the logo?'))
                onRemove()
                  .then(() => setMessage({ tone: 'success', text: 'Logo removed.' }))
                  .catch(fail);
            }}
          >
            Remove logo
          </Button>
        </div>
      )}
    </Panel>
  );
}
