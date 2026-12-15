import { zodResolver } from '@hookform/resolvers/zod';
import { emailChangeSchema } from '@raceorg/shared';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import type { z } from 'zod';
import { Button, DisplayField, FormMessage, LoadingState } from '../../components/ui/index.ts';
import { applyServerErrors } from '../../lib/auth.ts';
import { useEmailChange } from '../../lib/email-change.ts';

const dateTimeText = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

/**
 * FR-7.5: change your own sign-in email. The new address gets a link that
 * makes the change; until then you keep signing in with the current one.
 */
export function ChangeEmail({ email }: { email: string }) {
  const { status, ask, cancel } = useEmailChange();
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const form = useForm<
    z.input<typeof emailChangeSchema>,
    unknown,
    z.output<typeof emailChangeSchema>
  >({ resolver: zodResolver(emailChangeSchema), defaultValues: { newEmail: '', password: '' } });
  const { errors } = form.formState;

  const content = () => {
    if (status.isPending) return <LoadingState />;
    if (status.isError) return <FormMessage tone="error">Couldn’t load this.</FormMessage>;
    const { pending } = status.data;
    if (pending)
      return (
        <div className="flex flex-col gap-3">
          <FormMessage tone="success">
            We sent a link to {pending.newEmail}. Open it to finish the change; it works until{' '}
            {dateTimeText(pending.expiresAt)}. Until then, keep signing in with {email}.
          </FormMessage>
          <div>
            <Button variant="secondary" disabled={cancel.isPending} onClick={() => cancel.mutate()}>
              Cancel the change
            </Button>
          </div>
        </div>
      );
    if (!open)
      return (
        <div className="flex flex-wrap items-center gap-3">
          <p>
            You sign in with <span className="font-semibold">{email}</span>.
          </p>
          <Button variant="secondary" onClick={() => setOpen(true)}>
            Change email
          </Button>
        </div>
      );
    return (
      <form
        noValidate
        onSubmit={form.handleSubmit((values) => {
          setMessage(null);
          ask.mutate(values, {
            onSuccess: () => {
              form.reset();
              setOpen(false);
            },
            onError: (error) => setMessage(applyServerErrors(error, form.setError)),
          });
        })}
        className="flex flex-col gap-5"
      >
        {message && !errors.newEmail && !errors.password && (
          <FormMessage tone="error">{message}</FormMessage>
        )}
        {/* Tells password managers whose password this is, so they don't save the new address as the login. */}
        <input type="email" autoComplete="username" value={email} readOnly hidden />
        <DisplayField
          label="New email address"
          type="email"
          autoComplete="email"
          hint="We’ll send a link to this address. The change happens when you use it."
          error={errors.newEmail?.message}
          {...form.register('newEmail')}
        />
        <DisplayField
          label="Your password"
          type="password"
          autoComplete="current-password"
          error={errors.password?.message}
          {...form.register('password')}
        />
        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={ask.isPending}>
            Send confirmation link
          </Button>
          <Button
            variant="secondary"
            onClick={() => {
              setOpen(false);
              form.reset();
              setMessage(null);
            }}
          >
            Cancel
          </Button>
        </div>
      </form>
    );
  };

  return (
    <section aria-labelledby="email-heading" className="flex flex-col gap-4">
      <h2 id="email-heading" className="label-caps">
        Sign-in email
      </h2>
      {content()}
    </section>
  );
}
