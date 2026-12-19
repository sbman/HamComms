import { zodResolver } from '@hookform/resolvers/zod';
import { loginSchema, mfaLoginSchema, type MfaMethods, type SessionUser } from '@hamcomms/shared';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router';
import type { z } from 'zod';
import { Button, DisplayField, FormMessage, Panel } from '../../components/ui/index.ts';
import { api, ApiError } from '../../lib/api.ts';
import { applyServerErrors, safeNext, useSession, useSetSignedInUser } from '../../lib/auth.ts';
import { securityKeyProblem, securityKeysSupported, signInWithSecurityKey } from '../../lib/mfa.ts';
import { PageHeader } from '../PageHeader.tsx';

export function LoginPage() {
  const { data: user } = useSession();
  const [params] = useSearchParams();
  const next = safeNext(params.get('next'));
  const navigate = useNavigate();
  const setUser = useSetSignedInUser();
  const [message, setMessage] = useState<string | null>(null);
  const [challenge, setChallenge] = useState<{ token: string; methods: MfaMethods } | null>(null);
  const form = useForm<z.input<typeof loginSchema>, unknown, z.output<typeof loginSchema>>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  });
  const login = useMutation({
    mutationFn: (values: z.output<typeof loginSchema>) =>
      api<{ user: SessionUser | null; mfaChallenge?: string; mfaMethods?: MfaMethods }>(
        '/api/v1/auth/login',
        { method: 'POST', body: values },
      ),
    onSuccess: ({ user: signedIn, mfaChallenge, mfaMethods }) => {
      // FR-2.9: right password, but the account uses two-step sign-in.
      if (mfaChallenge)
        return setChallenge({
          token: mfaChallenge,
          methods: mfaMethods ?? { totp: true, securityKey: false },
        });
      setUser(signedIn);
      void navigate(next, { replace: true });
    },
    onError: (error) => setMessage(applyServerErrors(error, form.setError)),
  });

  if (user) return <Navigate to={next} replace />;
  if (challenge)
    return (
      <SecondStep
        challenge={challenge.token}
        methods={challenge.methods}
        onSignedIn={(signedIn) => {
          setUser(signedIn);
          void navigate(next, { replace: true });
        }}
        onExpired={(text) => {
          setChallenge(null);
          setMessage(text);
          form.setValue('password', '');
        }}
      />
    );
  const { errors } = form.formState;

  return (
    <>
      <PageHeader title="Sign in" />
      <Panel as="div">
        <form
          noValidate
          onSubmit={form.handleSubmit((values) => {
            setMessage(null);
            login.mutate(values);
          })}
          className="flex flex-col gap-5"
        >
          {message && <FormMessage tone="error">{message}</FormMessage>}
          <DisplayField
            label="Email"
            type="email"
            autoComplete="username"
            error={errors.email?.message}
            {...form.register('email')}
          />
          <DisplayField
            label="Password"
            type="password"
            autoComplete="current-password"
            error={errors.password?.message}
            {...form.register('password')}
          />
          <Button type="submit" disabled={login.isPending}>
            {login.isPending ? 'Signing in…' : 'Sign in'}
          </Button>
        </form>
      </Panel>
      <p className="mt-6 text-sm">
        <Link to="/forgot-password" className="focus-ring text-accent-text underline">
          Forgot your password?
        </Link>
      </p>
      <p className="mt-2 text-sm text-text-soft">
        New here? Accounts are by invitation only. Ask a member to invite you, or{' '}
        <Link to="/request-invitation" className="focus-ring text-accent-text underline">
          request an invitation
        </Link>
        .
      </p>
    </>
  );
}

/**
 * Second step of signing in (FR-2.9): a security key, a code from the
 * authenticator app, or a recovery code.
 */
function SecondStep({
  challenge,
  methods,
  onSignedIn,
  onExpired,
}: {
  challenge: string;
  methods: MfaMethods;
  onSignedIn: (user: SessionUser) => void;
  onExpired: (message: string) => void;
}) {
  const [message, setMessage] = useState<string | null>(null);
  const form = useForm<{ code: string }>({
    resolver: zodResolver(mfaLoginSchema.pick({ code: true })),
    defaultValues: { code: '' },
  });
  const failed = (error: unknown, setFieldErrors = false) => {
    if (error instanceof ApiError && error.code === 'MFA_CHALLENGE_EXPIRED') {
      onExpired(error.message);
      return;
    }
    if (error instanceof ApiError) {
      setMessage(setFieldErrors ? applyServerErrors(error, form.setError) : error.message);
      return;
    }
    setMessage(securityKeyProblem(error));
  };
  const verify = useMutation({
    mutationFn: (code: string) =>
      api<{ user: SessionUser }>('/api/v1/auth/login/mfa', {
        method: 'POST',
        body: { challenge, code },
      }),
    onSuccess: ({ user }) => onSignedIn(user),
    onError: (error) => failed(error, true),
  });
  const keySignIn = useMutation({
    mutationFn: () => signInWithSecurityKey<{ user: SessionUser }>(challenge),
    onSuccess: ({ user }) => onSignedIn(user),
    onError: (error) => failed(error),
  });
  const withKey = methods.securityKey && securityKeysSupported();
  const codeLabel = methods.totp ? 'Code from your app, or a recovery code' : 'Recovery code';

  return (
    <>
      <PageHeader title="Two-step sign-in">
        {withKey && methods.totp
          ? 'Use your security key, or enter the 6-digit code from your authenticator app.'
          : withKey
            ? 'Use your security key.'
            : 'Enter the 6-digit code from your authenticator app.'}{' '}
        If you have neither, enter one of your recovery codes.
      </PageHeader>
      <Panel as="div">
        <div className="flex flex-col gap-6">
          {message && !form.formState.errors.code && (
            <FormMessage tone="error">{message}</FormMessage>
          )}
          {withKey && (
            <Button
              autoFocus
              disabled={keySignIn.isPending}
              onClick={() => {
                setMessage(null);
                keySignIn.mutate();
              }}
            >
              {keySignIn.isPending ? 'Touch your key…' : 'Use security key'}
            </Button>
          )}
          <form
            noValidate
            onSubmit={form.handleSubmit(({ code }) => {
              setMessage(null);
              verify.mutate(code);
            })}
            className="flex flex-col gap-5"
          >
            <DisplayField
              label={codeLabel}
              autoComplete="one-time-code"
              inputMode="text"
              autoFocus={!withKey}
              error={form.formState.errors.code?.message}
              {...form.register('code')}
            />
            <Button
              type="submit"
              variant={withKey ? 'secondary' : 'primary'}
              disabled={verify.isPending}
            >
              {verify.isPending ? 'Checking…' : 'Sign in with code'}
            </Button>
          </form>
        </div>
      </Panel>
    </>
  );
}
