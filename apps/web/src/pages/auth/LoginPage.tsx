import { zodResolver } from '@hookform/resolvers/zod';
import { loginSchema, type SessionUser } from '@raceorg/shared';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router';
import type { z } from 'zod';
import { Button, DisplayField, FormMessage } from '../../components/ui/index.ts';
import { api } from '../../lib/api.ts';
import { applyServerErrors, safeNext, useSession, useSetSignedInUser } from '../../lib/auth.ts';
import { PageHeader } from '../PageHeader.tsx';

export function LoginPage() {
  const { data: user } = useSession();
  const [params] = useSearchParams();
  const next = safeNext(params.get('next'));
  const navigate = useNavigate();
  const setUser = useSetSignedInUser();
  const [message, setMessage] = useState<string | null>(null);
  const form = useForm<z.input<typeof loginSchema>, unknown, z.output<typeof loginSchema>>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  });
  const login = useMutation({
    mutationFn: (values: z.output<typeof loginSchema>) =>
      api<{ user: SessionUser }>('/api/v1/auth/login', { method: 'POST', body: values }),
    onSuccess: ({ user: signedIn }) => {
      setUser(signedIn);
      void navigate(next, { replace: true });
    },
    onError: (error) => setMessage(applyServerErrors(error, form.setError)),
  });

  if (user) return <Navigate to={next} replace />;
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
