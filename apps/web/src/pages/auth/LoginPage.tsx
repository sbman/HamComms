import { zodResolver } from '@hookform/resolvers/zod';
import { loginSchema, mfaLoginSchema, type SessionUser } from '@raceorg/shared';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router';
import type { z } from 'zod';
import { Button, DisplayField, FormMessage } from '../../components/ui/index.ts';
import { api, ApiError } from '../../lib/api.ts';
import { applyServerErrors, safeNext, useSession, useSetSignedInUser } from '../../lib/auth.ts';
import { PageHeader } from '../PageHeader.tsx';

export function LoginPage() {
  const { data: user } = useSession();
  const [params] = useSearchParams();
  const next = safeNext(params.get('next'));
  const navigate = useNavigate();
  const setUser = useSetSignedInUser();
  const [message, setMessage] = useState<string | null>(null);
  const [challenge, setChallenge] = useState<string | null>(null);
  const form = useForm<z.input<typeof loginSchema>, unknown, z.output<typeof loginSchema>>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  });
  const login = useMutation({
    mutationFn: (values: z.output<typeof loginSchema>) =>
      api<{ user: SessionUser | null; mfaChallenge?: string }>('/api/v1/auth/login', {
        method: 'POST',
        body: values,
      }),
    onSuccess: ({ user: signedIn, mfaChallenge }) => {
      // FR-2.9: right password, but the account uses two-step sign-in.
      if (mfaChallenge) return setChallenge(mfaChallenge);
      setUser(signedIn);
      void navigate(next, { replace: true });
    },
    onError: (error) => setMessage(applyServerErrors(error, form.setError)),
  });

  if (user) return <Navigate to={next} replace />;
  if (challenge)
    return (
      <SecondStep
        challenge={challenge}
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
          autoComplete="email"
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
      <p className="mt-6 text-sm">
        <Link to="/forgot-password" className="focus-ring text-accent-text underline">
          Forgot your password?
        </Link>
      </p>
      <p className="mt-2 text-sm text-text-soft">
        New here? Accounts are by invitation only; ask your group's Administrator.
      </p>
    </>
  );
}

/** Second step of signing in (FR-2.9): a code from the authenticator app, or a recovery code. */
function SecondStep({
  challenge,
  onSignedIn,
  onExpired,
}: {
  challenge: string;
  onSignedIn: (user: SessionUser) => void;
  onExpired: (message: string) => void;
}) {
  const [message, setMessage] = useState<string | null>(null);
  const form = useForm<{ code: string }>({
    resolver: zodResolver(mfaLoginSchema.pick({ code: true })),
    defaultValues: { code: '' },
  });
  const verify = useMutation({
    mutationFn: (code: string) =>
      api<{ user: SessionUser }>('/api/v1/auth/login/mfa', {
        method: 'POST',
        body: { challenge, code },
      }),
    onSuccess: ({ user }) => onSignedIn(user),
    onError: (error) => {
      if (error instanceof ApiError && error.code === 'MFA_CHALLENGE_EXPIRED') {
        onExpired(error.message);
        return;
      }
      setMessage(applyServerErrors(error, form.setError));
    },
  });

  return (
    <>
      <PageHeader title="Two-step sign-in">
        Enter the 6-digit code from your authenticator app. If you don’t have your phone, enter one
        of your recovery codes.
      </PageHeader>
      <form
        noValidate
        onSubmit={form.handleSubmit(({ code }) => {
          setMessage(null);
          verify.mutate(code);
        })}
        className="flex flex-col gap-5"
      >
        {message && !form.formState.errors.code && (
          <FormMessage tone="error">{message}</FormMessage>
        )}
        <DisplayField
          label="Code"
          autoComplete="one-time-code"
          inputMode="text"
          autoFocus
          error={form.formState.errors.code?.message}
          {...form.register('code')}
        />
        <Button type="submit" disabled={verify.isPending}>
          {verify.isPending ? 'Checking…' : 'Sign in'}
        </Button>
      </form>
    </>
  );
}
