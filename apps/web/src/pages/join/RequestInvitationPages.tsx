import { zodResolver } from '@hookform/resolvers/zod';
import { invitationRequestSchema } from '@hamcomms/shared';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useSearchParams } from 'react-router';
import type { z } from 'zod';
import {
  CallsignInput,
  Button,
  DisplayField,
  ErrorState,
  FormMessage,
  LoadingState,
  Panel,
  Select,
  TextAreaField,
} from '../../components/ui/index.ts';
import { ApiError } from '../../lib/api.ts';
import { applyServerErrors } from '../../lib/auth.ts';
import { browserCountry, countryOptions } from '../../lib/countries.ts';
import {
  useConfirmInvitationRequest,
  useSubmitInvitationRequest,
} from '../../lib/invitation-requests.ts';
import { PageHeader } from '../PageHeader.tsx';

type Input = z.input<typeof invitationRequestSchema>;
type Output = z.output<typeof invitationRequestSchema>;

function BackToSignIn() {
  return (
    <p className="mt-6 text-sm">
      <Link to="/login" className="focus-ring text-accent-text underline">
        Back to sign in
      </Link>
    </p>
  );
}

/**
 * FR-18.1: anyone can ask to join. U.S. licensees are checked against the
 * FCC's licence data (FR-18.4); anyone can name a member who knows them
 * (FR-18.6); everything else is reviewed by an Administrator (FR-18.7).
 */
export function RequestInvitationPage() {
  const countries = useMemo(() => countryOptions(), []);
  const [sent, setSent] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const form = useForm<Input, unknown, Output>({
    resolver: zodResolver(invitationRequestSchema),
    defaultValues: {
      fullName: '',
      callsign: '',
      email: '',
      countryCode: countries.some((c) => c.value === browserCountry()) ? browserCountry() : '',
      voucherCallsign: '',
      note: '',
      website: '',
    },
  });
  const submit = useSubmitInvitationRequest();
  const { errors } = form.formState;

  if (sent)
    return (
      <>
        <PageHeader title="Check your email" />
        <FormMessage tone="success">
          We’ve sent you an email. Open the link in it within 7 days to confirm your address and
          send your request. If it doesn’t arrive, check your spam folder.
        </FormMessage>
        <BackToSignIn />
      </>
    );

  return (
    <>
      <PageHeader title="Request an invitation">
        HamComms is for amateur radio operators who volunteer communications at public events.
        Accounts are by invitation. Ask for one here: U.S. licences are checked against the FCC’s
        licence data, and a member who knows you can vouch for you. Otherwise an Administrator
        reviews your request.
      </PageHeader>
      <Panel as="div">
        <form
          noValidate
          className="flex flex-col gap-5"
          onSubmit={form.handleSubmit((values) => {
            setMessage(null);
            submit.mutate(values, {
              onSuccess: () => setSent(true),
              onError: (error) => setMessage(applyServerErrors(error, form.setError)),
            });
          })}
        >
          {message && <FormMessage tone="error">{message}</FormMessage>}
          <DisplayField
            label="Full name"
            autoComplete="name"
            hint="As it appears on your licence."
            error={errors.fullName?.message}
            {...form.register('fullName')}
          />
          <CallsignInput
            label="Callsign"
            error={errors.callsign?.message}
            {...form.register('callsign')}
          />
          <DisplayField
            label="Email"
            type="email"
            autoComplete="email"
            error={errors.email?.message}
            {...form.register('email')}
          />
          <Select
            label="Country of your licence"
            error={errors.countryCode?.message}
            options={[{ value: '', label: 'Choose a country' }, ...countries]}
            {...form.register('countryCode')}
          />
          <CallsignInput
            label="A member who knows you (optional)"
            hint="Their callsign. We’ll ask them to vouch for you."
            error={errors.voucherCallsign?.message}
            {...form.register('voucherCallsign')}
          />
          <TextAreaField
            label="Anything else we should know (optional)"
            hint="For example, the groups or events you work with."
            rows={3}
            error={errors.note?.message}
            {...form.register('note')}
          />
          {/* FR-18.11: a trap for bots. People never see this field. */}
          <div hidden>
            <label>
              Website
              <input type="text" tabIndex={-1} autoComplete="off" {...form.register('website')} />
            </label>
          </div>
          <p className="text-sm text-text-soft">
            We use these details only to decide your request. They’re deleted 90 days after it’s
            decided.
          </p>
          <Button type="submit" disabled={submit.isPending}>
            {submit.isPending ? 'Sending…' : 'Send request'}
          </Button>
        </form>
      </Panel>
      <BackToSignIn />
    </>
  );
}

/** FR-18.2: the link in the confirmation email. */
export function ConfirmInvitationRequestPage() {
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const confirm = useConfirmInvitationRequest();
  const started = useRef(false);
  useEffect(() => {
    // Once only, also under React's development double effects.
    if (!token || started.current) return;
    started.current = true;
    confirm.mutate(token);
  }, [token, confirm]);

  if (!token || confirm.isError)
    return (
      <>
        <PageHeader title="Request an invitation" />
        <ErrorState
          title="This link isn’t valid"
          message={
            confirm.error instanceof ApiError
              ? confirm.error.message
              : 'Check that you used the whole link from the email.'
          }
        />
        <p className="mt-6 text-sm">
          <Link to="/request-invitation" className="focus-ring text-accent-text underline">
            Ask again
          </Link>
        </p>
      </>
    );
  if (!confirm.isSuccess) return <LoadingState label="Confirming your request" />;
  return (
    <>
      <PageHeader title="Thank you" />
      <FormMessage tone="success">
        Your request has been sent. We’ll email you when it has been decided: often within minutes,
        or a few days if someone needs to look at it.
      </FormMessage>
      <BackToSignIn />
    </>
  );
}
