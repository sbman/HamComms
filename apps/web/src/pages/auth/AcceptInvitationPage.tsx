import { zodResolver } from '@hookform/resolvers/zod';
import {
  callsignSchema,
  fullNameSchema,
  passwordSchema,
  phoneSchema,
  type InvitationRole,
  withArticle,
  type SessionUser,
} from '@raceorg/shared';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { z } from 'zod';
import {
  Button,
  CallsignInput,
  DisplayField,
  ErrorState,
  FormMessage,
  LedSwitch,
  LoadingState,
} from '../../components/ui/index.ts';
import { api, ApiError } from '../../lib/api.ts';
import { applyServerErrors, useSetSignedInUser } from '../../lib/auth.ts';
import { PageHeader } from '../PageHeader.tsx';

interface InvitationDetails {
  email: string;
  role: InvitationRole;
  roleLabel: string;
  organizationName: string;
  races: { id: string; name: string }[];
  expiresAt: string;
}

/**
 * One form for every role. Operators and Administrators must also give their
 * callsign and phone (FR-3.7); Race Organizers don't have those fields.
 */
const acceptFormSchema = (isOperator: boolean) =>
  z
    .object({
      fullName: fullNameSchema,
      password: passwordSchema,
      confirm: z.string(),
      callsign: z.string(),
      mobilePhone: z.string(),
      contactSharing: z.boolean(),
    })
    .superRefine((v, ctx) => {
      if (v.password !== v.confirm) {
        ctx.addIssue({ code: 'custom', path: ['confirm'], message: 'The passwords don’t match.' });
      }
      if (!isOperator) return;
      for (const [field, schema] of [
        ['callsign', callsignSchema],
        ['mobilePhone', phoneSchema],
      ] as const) {
        const result = schema.safeParse(v[field]);
        if (!result.success) {
          ctx.addIssue({
            code: 'custom',
            path: [field],
            message: result.error.issues[0]?.message ?? 'Invalid value.',
          });
        }
      }
    });

type FormValues = z.infer<ReturnType<typeof acceptFormSchema>>;

function AcceptForm({ token, invitation }: { token: string; invitation: InvitationDetails }) {
  const isOperator = invitation.role !== 'organizer';
  const navigate = useNavigate();
  const setUser = useSetSignedInUser();
  const [message, setMessage] = useState<string | null>(null);
  const form = useForm<FormValues>({
    resolver: zodResolver(acceptFormSchema(isOperator)),
    defaultValues: {
      fullName: '',
      password: '',
      confirm: '',
      callsign: '',
      mobilePhone: '',
      contactSharing: false,
    },
  });
  const accept = useMutation({
    mutationFn: ({ confirm: _confirm, ...values }: FormValues) =>
      api<{ user: SessionUser }>('/api/v1/invitations/accept', {
        method: 'POST',
        body: isOperator
          ? { token, ...values }
          : { token, fullName: values.fullName, password: values.password },
      }),
    onSuccess: ({ user }) => {
      setUser(user);
      void navigate('/mine', { replace: true });
    },
    onError: (error) => setMessage(applyServerErrors(error, form.setError)),
  });
  const { errors } = form.formState;

  return (
    <form
      noValidate
      onSubmit={form.handleSubmit((values) => {
        setMessage(null);
        accept.mutate(values);
      })}
      className="flex flex-col gap-5"
    >
      {message && <FormMessage tone="error">{message}</FormMessage>}
      {/* The sign-in name for password managers; without it they guess (e.g. the phone number). */}
      <DisplayField
        label="Email"
        type="email"
        name="email"
        autoComplete="username"
        value={invitation.email}
        readOnly
        hint="Your sign-in address."
      />
      <DisplayField
        label="Full name"
        autoComplete="name"
        error={errors.fullName?.message}
        {...form.register('fullName')}
      />
      {isOperator && (
        <>
          <CallsignInput
            label="Callsign"
            error={errors.callsign?.message}
            {...form.register('callsign')}
          />
          <DisplayField
            label="Mobile phone"
            type="tel"
            autoComplete="tel"
            error={errors.mobilePhone?.message}
            {...form.register('mobilePhone')}
          />
          <div className="flex flex-col gap-2">
            <Controller
              control={form.control}
              name="contactSharing"
              render={({ field }) => (
                <LedSwitch
                  label="Share my phone and email with my race team"
                  checked={field.value}
                  onChange={field.onChange}
                />
              )}
            />
            <p className="text-sm text-text-soft">
              If on, operators assigned to the same race as you, and that race's Race Organizers,
              can see your phone number and email address. Administrators and your race's
              Coordinators can always see them. You can change this later in your profile.
            </p>
          </div>
        </>
      )}
      <DisplayField
        label="Password"
        type="password"
        autoComplete="new-password"
        hint="At least 12 characters. A short phrase is easy to remember."
        error={errors.password?.message}
        {...form.register('password')}
      />
      <DisplayField
        label="Confirm password"
        type="password"
        autoComplete="new-password"
        error={errors.confirm?.message}
        {...form.register('confirm')}
      />
      <Button type="submit" disabled={accept.isPending}>
        {accept.isPending ? 'Creating account…' : 'Create account'}
      </Button>
    </form>
  );
}

/** FR-3.7: accept an invitation, set a password and complete the profile. */
export function AcceptInvitationPage() {
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const invitation = useQuery({
    queryKey: ['invitation-lookup', token],
    queryFn: ({ signal }) =>
      api<InvitationDetails>(`/api/v1/invitations/lookup?token=${encodeURIComponent(token)}`, {
        signal,
      }),
    enabled: token !== '',
    retry: false,
  });

  if (!token || invitation.isError) {
    const message =
      invitation.error instanceof ApiError
        ? invitation.error.message
        : 'This invitation link is incomplete or invalid.';
    return (
      <>
        <PageHeader title="Invitation" />
        <ErrorState title="Link not valid" message={message} />
        <p className="mt-6 text-sm">
          Already have an account?{' '}
          <Link to="/login" className="focus-ring text-accent-text underline">
            Sign in
          </Link>
        </p>
      </>
    );
  }
  if (invitation.isPending) return <LoadingState label="Checking invitation" />;

  const details = invitation.data;
  return (
    <>
      <PageHeader title="Welcome aboard">
        You've been invited to {details.organizationName} as{' '}
        {withArticle(details.roleLabel).split(' ')[0]} <strong>{details.roleLabel}</strong>
        {details.races.length > 0 && <> for {details.races.map((r) => r.name).join(', ')}</>}. Set
        up your account to continue.
      </PageHeader>
      <AcceptForm token={token} invitation={details} />
    </>
  );
}
