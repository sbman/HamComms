import { zodResolver } from '@hookform/resolvers/zod';
import {
  callsignSchema,
  emailSchema,
  fullNameSchema,
  INVITATION_EMAIL_MISMATCH,
  passwordSchema,
  phoneSchema,
  type InvitationRole,
  withArticle,
  type PlaceMatch,
  type SessionUser,
} from '@hamcomms/shared';
import { GROUP_SHARING_HELP } from '../profile/ProfileForm.tsx';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { z } from 'zod';
import {
  Button,
  CallsignInput,
  DisplayField,
  PasswordField,
  ErrorState,
  FormMessage,
  LedSwitch,
  LoadingState,
  Panel,
  Select,
} from '../../components/ui/index.ts';
import { api, ApiError } from '../../lib/api.ts';
import { applyServerErrors, useSetSignedInUser } from '../../lib/auth.ts';
import { useInvitationPlaceReverse, useMapSource } from '../../lib/maps.ts';
import { toHomeLocation, useInvitationPlaceLookup } from '../../lib/search.ts';
import { PageHeader } from '../PageHeader.tsx';
import { PlacePicker } from '../places/PlacePicker.tsx';

/** The current terms of use (FR-21.2). */
interface Terms {
  version: number;
  body: string;
}

interface InvitationDetails {
  email: string;
  role: InvitationRole;
  roleLabel: string;
  organizationName: string;
  events: { id: string; name: string }[];
  expiresAt: string;
  tshirtSizes: string[];
  /** FR-16.2: from an import, offered on the profile screen. */
  fullName?: string | null;
  callsign?: string | null;
}

/**
 * Accepting an invitation takes two screens: first the email and password, then
 * the profile. Password managers decide the saved username from the fields typed
 * in the same form as a new password, so a phone number there would be saved as
 * the username, and a filled-in, read-only email isn't counted at all. So the
 * email is typed (and must match the invitation), beside the password.
 */
function AcceptForm({ token, invitation }: { token: string; invitation: InvitationDetails }) {
  const terms = useQuery({
    queryKey: ['terms'],
    queryFn: ({ signal }) => api<Terms>('/api/v1/terms', { signal }),
  });
  const [password, setPassword] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  // Kept if the person comes back to the first screen, so they needn't type it again.
  const [typedEmail, setTypedEmail] = useState('');
  if (terms.isError)
    return (
      <ErrorState title="Couldn’t load the terms of use" message="Reload the page to try again." />
    );
  if (terms.isPending) return <LoadingState label="Loading the terms of use" />;
  return password === null ? (
    <PasswordStep
      token={token}
      email={invitation.email}
      terms={terms.data}
      typedEmail={typedEmail}
      serverError={passwordError}
      onDone={(chosen, emailTyped) => {
        setPasswordError(null);
        setTypedEmail(emailTyped);
        setPassword(chosen);
      }}
    />
  ) : (
    <ProfileStep
      token={token}
      invitation={invitation}
      password={password}
      termsVersion={terms.data.version}
      onBack={(error) => {
        setPasswordError(error ?? null);
        setPassword(null);
      }}
    />
  );
}

/** Moves focus to a step's heading when the step appears, for screen readers and keyboards. */
function StepHeading({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => ref.current?.focus(), []);
  return (
    <h2 ref={ref} tabIndex={-1} className="label-caps outline-none">
      {children}
    </h2>
  );
}

const passwordStepSchema = (invitedEmail: string) =>
  z
    .object({
      email: emailSchema,
      password: passwordSchema,
      confirm: z.string(),
      acceptTerms: z.boolean(),
    })
    .refine((v) => v.email === invitedEmail.toLowerCase(), {
      path: ['email'],
      error: INVITATION_EMAIL_MISMATCH,
    })
    .refine((v) => v.password === v.confirm, {
      path: ['confirm'],
      error: 'The passwords don’t match.',
    })
    .refine((v) => v.acceptTerms, {
      path: ['acceptTerms'],
      error: 'Accept the terms of use to join.',
    });

function PasswordStep({
  token,
  email,
  terms,
  typedEmail,
  serverError,
  onDone,
}: {
  token: string;
  /** The invited address, which the person types again. */
  email: string;
  terms: Terms;
  typedEmail: string;
  serverError: string | null;
  onDone: (password: string, typedEmail: string) => void;
}) {
  const [message, setMessage] = useState<string | null>(null);
  const form = useForm<
    z.input<ReturnType<typeof passwordStepSchema>>,
    unknown,
    z.output<ReturnType<typeof passwordStepSchema>>
  >({
    resolver: zodResolver(passwordStepSchema(email)),
    // Coming back from the second step, the terms were already accepted.
    defaultValues: { email: typedEmail, password: '', confirm: '', acceptTerms: typedEmail !== '' },
  });
  // A password refused at the end (e.g. it contains the name given later) comes back here.
  const { setError } = form;
  useEffect(() => {
    if (serverError) setError('password', { type: 'server', message: serverError });
  }, [serverError, setError]);
  const check = useMutation({
    mutationFn: (values: { email: string; password: string }) =>
      api('/api/v1/invitations/check-password', {
        method: 'POST',
        body: { token, ...values },
      }),
    onSuccess: (_data, values) => onDone(values.password, values.email),
    onError: (error) => setMessage(applyServerErrors(error, form.setError)),
  });
  const { errors } = form.formState;

  return (
    <Panel as="div">
      <form
        noValidate
        onSubmit={form.handleSubmit(({ email: typed, password }) => {
          setMessage(null);
          check.mutate({ email: typed, password });
        })}
        className="flex flex-col gap-5"
      >
        <StepHeading>Step 1 of 2: Choose a password</StepHeading>
        {message && !errors.password && !errors.email && (
          <FormMessage tone="error">{message}</FormMessage>
        )}
        <DisplayField
          label="Email"
          type="email"
          autoComplete="username"
          hint={`Type the address this invitation was sent to, ${email}. You’ll sign in with it.`}
          error={errors.email?.message}
          {...form.register('email')}
        />
        <PasswordField
          label="Password"
          autoComplete="new-password"
          hint="At least 12 characters. A short phrase is easy to remember."
          error={errors.password?.message}
          {...form.register('password')}
        />
        <PasswordField
          label="Confirm password"
          autoComplete="new-password"
          error={errors.confirm?.message}
          {...form.register('confirm')}
        />
        <div className="flex flex-col gap-2">
          <h3 className="label-caps">Terms of use</h3>
          <article
            aria-label={`Terms of use, version ${terms.version}`}
            className="lcd rich-text max-h-72 overflow-y-auto p-4"
            tabIndex={0}
            dangerouslySetInnerHTML={{ __html: terms.body }}
          />
          <label className="flex min-h-11 items-center gap-3">
            <input
              type="checkbox"
              className="focus-ring size-5 accent-[var(--ro-accent-fill)]"
              aria-invalid={errors.acceptTerms ? true : undefined}
              aria-describedby={errors.acceptTerms ? 'accept-terms-error' : undefined}
              {...form.register('acceptTerms')}
            />
            I have read and accept the terms of use (version {terms.version}).
          </label>
          {errors.acceptTerms && (
            <p id="accept-terms-error" role="alert" className="text-sm text-alert">
              {errors.acceptTerms.message}
            </p>
          )}
        </div>
        <Button type="submit" disabled={check.isPending}>
          {check.isPending ? 'Checking…' : 'Continue'}
        </Button>
      </form>
    </Panel>
  );
}

/**
 * Operators and Administrators also give their callsign, phone and T-shirt
 * size (FR-3.7, FR-7.3); Event Organizers don't have those fields.
 */
const profileStepSchema = (isOperator: boolean) =>
  z
    .object({
      fullName: fullNameSchema,
      callsign: z.string(),
      mobilePhone: z.string(),
      contactSharing: z.boolean(),
      groupContactSharing: z.boolean(),
      tshirtSize: z.string(),
    })
    .superRefine((v, ctx) => {
      // FR-7.19: an Event Organizer's callsign is optional, but checked when given.
      if (!isOperator) {
        if (v.callsign.trim() && !callsignSchema.safeParse(v.callsign).success)
          ctx.addIssue({ code: 'custom', path: ['callsign'], message: 'Enter a valid callsign.' });
        return;
      }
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
      if (!v.tshirtSize) {
        ctx.addIssue({
          code: 'custom',
          path: ['tshirtSize'],
          message: 'Choose your T-shirt size.',
        });
      }
    });

type ProfileValues = z.infer<ReturnType<typeof profileStepSchema>>;

function ProfileStep({
  token,
  invitation,
  password,
  termsVersion,
  onBack,
}: {
  token: string;
  invitation: InvitationDetails;
  password: string;
  termsVersion: number;
  onBack: (passwordError?: string) => void;
}) {
  const isOperator = invitation.role !== 'organizer';
  const navigate = useNavigate();
  // FR-3.7, FR-7.11: looked up with the invitation's link, since they aren't signed in yet.
  const placeLookup = useInvitationPlaceLookup(token);
  const placeReverse = useInvitationPlaceReverse(token);
  const mapSource = useMapSource();
  const [home, setHome] = useState<PlaceMatch | null>(null);
  const setUser = useSetSignedInUser();
  const [message, setMessage] = useState<string | null>(null);
  const form = useForm<ProfileValues>({
    resolver: zodResolver(profileStepSchema(isOperator)),
    defaultValues: {
      fullName: invitation.fullName ?? '',
      callsign: invitation.callsign ?? '',
      mobilePhone: '',
      contactSharing: false,
      groupContactSharing: false,
      tshirtSize: '',
    },
  });
  const accept = useMutation({
    mutationFn: (values: ProfileValues) =>
      api<{ user: SessionUser }>('/api/v1/invitations/accept', {
        method: 'POST',
        body: isOperator
          ? {
              token,
              password,
              termsVersion,
              ...values,
              ...(home ? { homeLocation: toHomeLocation(home) } : {}),
            }
          : {
              token,
              password,
              termsVersion,
              fullName: values.fullName,
              ...(values.callsign.trim() ? { callsign: values.callsign } : {}),
            },
      }),
    onSuccess: ({ user }) => {
      setUser(user);
      void navigate('/home', { replace: true });
    },
    onError: (error) => {
      // e.g. the password contains the name given here: choose another one.
      if (error instanceof ApiError && error.fields?.password) {
        onBack(error.fields.password);
        return;
      }
      setMessage(applyServerErrors(error, form.setError));
    },
  });
  const { errors } = form.formState;

  return (
    <Panel as="div">
      <form
        noValidate
        onSubmit={form.handleSubmit((values) => {
          setMessage(null);
          accept.mutate(values);
        })}
        className="flex flex-col gap-5"
      >
        <StepHeading>Step 2 of 2: Your details</StepHeading>
        {message && <FormMessage tone="error">{message}</FormMessage>}
        <DisplayField
          label="Full name"
          autoComplete="name"
          error={errors.fullName?.message}
          {...form.register('fullName')}
        />
        {!isOperator && (
          <CallsignInput
            label="Callsign (optional)"
            hint="If you are a licensed amateur radio operator."
            error={errors.callsign?.message}
            {...form.register('callsign')}
          />
        )}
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
                    label="Share my phone and email with my event team"
                    checked={field.value}
                    onChange={field.onChange}
                  />
                )}
              />
              <p className="text-sm text-text-soft">
                If on, operators assigned to the same event as you, and that event's Event
                Organizers, can see your phone number and email address. Administrators and your
                event's Coordinators can always see them. You can change this later in your profile.
              </p>
            </div>
            <div className="flex flex-col gap-2">
              <Controller
                control={form.control}
                name="groupContactSharing"
                render={({ field }) => (
                  <LedSwitch
                    label="Share my phone and email with the members of my groups"
                    checked={field.value}
                    onChange={field.onChange}
                  />
                )}
              />
              <p className="text-sm text-text-soft">{GROUP_SHARING_HELP}</p>
            </div>
            <div className="flex flex-col gap-2">
              <p className="label-caps">Home location</p>
              {home ? (
                <p className="flex flex-wrap items-center gap-3">
                  <span>{home.label}</span>
                  <Button variant="secondary" onClick={() => setHome(null)}>
                    Change
                  </Button>
                </p>
              ) : (
                <PlacePicker
                  label="Town, or postal code with country"
                  lookup={placeLookup}
                  map={{
                    source: mapSource,
                    reverse: placeReverse,
                    hint: 'Or choose it on the map. Only a point about 1 km across is kept.',
                  }}
                  onChoose={setHome}
                />
              )}
              <p className="text-sm text-text-soft">
                Used only to show how far away events are; stored to about 1 km and never shown to
                anyone. You can add or change it later in your profile.
              </p>
            </div>
            <Select
              label="T-shirt size"
              error={errors.tshirtSize?.message}
              options={[
                { value: '', label: 'Choose a size' },
                ...invitation.tshirtSizes.map((size) => ({ value: size, label: size })),
              ]}
              {...form.register('tshirtSize')}
            />
          </>
        )}
        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={accept.isPending}>
            {accept.isPending ? 'Creating account…' : 'Create account'}
          </Button>
          <Button variant="secondary" onClick={() => onBack()}>
            Back
          </Button>
        </div>
      </form>
    </Panel>
  );
}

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
        {details.events.length > 0 && <> for {details.events.map((r) => r.name).join(', ')}</>}. Set
        up your account to continue.
      </PageHeader>
      <AcceptForm token={token} invitation={details} />
    </>
  );
}
