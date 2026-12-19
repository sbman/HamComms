import type { SessionUser } from '@hamcomms/shared';
import { useMutation } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router';
import { Button, FormMessage, Panel } from '../../components/ui/index.ts';
import { api, ApiError } from '../../lib/api.ts';
import { useSetSignedInUser } from '../../lib/auth.ts';
import { PageHeader } from '../PageHeader.tsx';

/**
 * FR-7.5: the link sent to a new sign-in email. It needs a click, because
 * some mail systems open links in emails to scan them.
 */
export function ConfirmEmailPage() {
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const setUser = useSetSignedInUser();
  const confirm = useMutation({
    mutationFn: () =>
      api<{ email: string; user: SessionUser | null }>('/api/v1/auth/email-change/confirm', {
        method: 'POST',
        body: { token },
      }),
    onSuccess: ({ user }) => {
      if (user) setUser(user);
    },
  });
  const link = 'focus-ring text-accent-text underline';

  return (
    <>
      <PageHeader title="Confirm your new email" />
      {confirm.isSuccess ? (
        <FormMessage tone="success">
          Done. You now sign in with {confirm.data.email}, and you’ve been signed out on your other
          devices.{' '}
          {confirm.data.user ? (
            <Link to="/profile/security" className={link}>
              Back to your profile
            </Link>
          ) : (
            <Link to="/login" className={link}>
              Sign in
            </Link>
          )}
        </FormMessage>
      ) : !token ? (
        <FormMessage tone="error">
          This link is incomplete. Copy the whole link from the email.
        </FormMessage>
      ) : (
        <Panel as="div">
          <div className="flex flex-col gap-5">
            {confirm.isError && (
              <FormMessage tone="error">
                {confirm.error instanceof ApiError
                  ? confirm.error.message
                  : 'Something went wrong. Check your connection and try again.'}
              </FormMessage>
            )}
            <p>Use this address to sign in to HamComms from now on?</p>
            <Button disabled={confirm.isPending} onClick={() => confirm.mutate()}>
              Confirm new email
            </Button>
          </div>
        </Panel>
      )}
    </>
  );
}
