import { zodResolver } from '@hookform/resolvers/zod';
import { passwordResetRequestSchema, passwordSchema } from '@hamcomms/shared';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useSearchParams } from 'react-router';
import { z } from 'zod';
import { Button, DisplayField, FormMessage, Panel } from '../../components/ui/index.ts';
import { api } from '../../lib/api.ts';
import { applyServerErrors } from '../../lib/auth.ts';
import { PageHeader } from '../PageHeader.tsx';

/** FR-2.5: ask for a reset link. The answer never says whether the email has an account. */
export function ForgotPasswordPage() {
  const [sent, setSent] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const form = useForm<
    z.input<typeof passwordResetRequestSchema>,
    unknown,
    z.output<typeof passwordResetRequestSchema>
  >({ resolver: zodResolver(passwordResetRequestSchema), defaultValues: { email: '' } });
  const request = useMutation({
    mutationFn: (values: z.output<typeof passwordResetRequestSchema>) =>
      api('/api/v1/auth/password-reset/request', { method: 'POST', body: values }),
    onSuccess: () => setSent(true),
    onError: (error) => setMessage(applyServerErrors(error, form.setError)),
  });

  return (
    <>
      <PageHeader title="Reset password">
        Enter your email address and we'll send you a link to choose a new password.
      </PageHeader>
      {sent ? (
        <FormMessage tone="success">
          If an account exists for that address, a reset link is on its way. It expires in one hour.
        </FormMessage>
      ) : (
        <Panel as="div">
          <form
            noValidate
            onSubmit={form.handleSubmit((values) => request.mutate(values))}
            className="flex flex-col gap-5"
          >
            {message && <FormMessage tone="error">{message}</FormMessage>}
            <DisplayField
              label="Email"
              type="email"
              autoComplete="email"
              error={form.formState.errors.email?.message}
              {...form.register('email')}
            />
            <Button type="submit" disabled={request.isPending}>
              Send reset link
            </Button>
          </form>
        </Panel>
      )}
      <p className="mt-6 text-sm">
        <Link to="/login" className="focus-ring text-accent-text underline">
          Back to sign in
        </Link>
      </p>
    </>
  );
}

const newPasswordSchema = z
  .object({ password: passwordSchema, confirm: z.string() })
  .refine((v) => v.password === v.confirm, {
    path: ['confirm'],
    error: 'The passwords don’t match.',
  });

/** FR-2.5: choose a new password from an emailed link. */
export function ResetPasswordPage() {
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const [done, setDone] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const form = useForm<z.infer<typeof newPasswordSchema>>({
    resolver: zodResolver(newPasswordSchema),
    defaultValues: { password: '', confirm: '' },
  });
  const confirm = useMutation({
    mutationFn: (password: string) =>
      api('/api/v1/auth/password-reset/confirm', { method: 'POST', body: { token, password } }),
    onSuccess: () => setDone(true),
    onError: (error) => setMessage(applyServerErrors(error, form.setError)),
  });
  const { errors } = form.formState;

  return (
    <>
      <PageHeader title="Choose a new password" />
      {done ? (
        <FormMessage tone="success">
          Your password has been changed and you've been signed out everywhere.{' '}
          <Link to="/login" className="focus-ring text-accent-text underline">
            Sign in
          </Link>{' '}
          with your new password.
        </FormMessage>
      ) : !token ? (
        <FormMessage tone="error">This reset link is incomplete. Request a new one.</FormMessage>
      ) : (
        <Panel as="div">
          <form
            noValidate
            onSubmit={form.handleSubmit(({ password }) => confirm.mutate(password))}
            className="flex flex-col gap-5"
          >
            {message && <FormMessage tone="error">{message}</FormMessage>}
            <DisplayField
              label="New password"
              type="password"
              autoComplete="new-password"
              hint="At least 12 characters. A short phrase is easy to remember."
              error={errors.password?.message}
              {...form.register('password')}
            />
            <DisplayField
              label="Confirm new password"
              type="password"
              autoComplete="new-password"
              error={errors.confirm?.message}
              {...form.register('confirm')}
            />
            <Button type="submit" disabled={confirm.isPending}>
              Save password
            </Button>
          </form>
        </Panel>
      )}
      {!done && (
        <p className="mt-6 text-sm">
          <Link to="/forgot-password" className="focus-ring text-accent-text underline">
            Request a new link
          </Link>
        </p>
      )}
    </>
  );
}
