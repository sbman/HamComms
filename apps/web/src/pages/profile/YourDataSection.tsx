import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { Button, DisplayField, FormMessage } from '../../components/ui/index.ts';
import { api, ApiError } from '../../lib/api.ts';

/**
 * FR-21.3, FR-21.4, FR-21.5: download your data, close your account, and
 * report a member to the Administrators.
 */
export function YourDataSection({ email }: { email: string }) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [closing, setClosing] = useState(false);
  const [password, setPassword] = useState('');
  const check = useQuery({
    queryKey: ['profile', 'close'],
    enabled: closing,
    queryFn: ({ signal }) => api<{ blocked: string | null }>('/api/v1/profile/close', { signal }),
  });
  const close = useMutation({
    mutationFn: () => api('/api/v1/profile/close', { method: 'POST', body: { password } }),
    onSuccess: () => {
      queryClient.clear();
      void navigate('/', { replace: true });
    },
  });
  const passwordError = close.error instanceof ApiError ? close.error.fields?.password : undefined;

  return (
    <section aria-labelledby="your-data-heading" className="lcd flex flex-col gap-4 p-5">
      <h2 id="your-data-heading" className="label-caps">
        Your data
      </h2>
      <p className="text-sm text-text-soft">
        What HamComms keeps and why is in the{' '}
        <Link to="/privacy" className="focus-ring text-accent-text underline">
          privacy policy
        </Link>
        ; see also the{' '}
        <Link to="/terms" className="focus-ring text-accent-text underline">
          terms of use
        </Link>
        .
      </p>
      <div className="flex flex-wrap gap-3">
        <a
          href="/api/v1/profile/export"
          download
          className="focus-ring key-face inline-flex h-11 items-center px-4 font-display text-sm font-semibold tracking-[0.08em] uppercase"
        >
          Download my data
        </a>
        <Link
          to="/report?type=member"
          className="focus-ring key-face inline-flex h-11 items-center px-4 font-display text-sm font-semibold tracking-[0.08em] uppercase"
        >
          Report a member
        </Link>
      </div>
      {!closing ? (
        <div>
          <Button variant="danger" onClick={() => setClosing(true)}>
            Close my account…
          </Button>
        </div>
      ) : (
        <form
          aria-label="Close my account"
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            close.mutate();
          }}
        >
          <p>
            Closing your account deletes your profile, contact details, home location and gear, and
            signs you out everywhere. Events you worked and reports you wrote are kept under “Former
            member”, without your name or callsign. This can’t be undone.
          </p>
          {check.data?.blocked && <FormMessage tone="error">{check.data.blocked}</FormMessage>}
          {close.isError && !passwordError && (
            <FormMessage tone="error">
              {close.error instanceof ApiError ? close.error.message : 'That didn’t work.'}
            </FormMessage>
          )}
          <input type="hidden" autoComplete="username" value={email} readOnly />
          <DisplayField
            label="Your password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            error={passwordError}
          />
          <div className="flex flex-wrap gap-3">
            <Button
              type="submit"
              variant="danger"
              disabled={!password || close.isPending || !!check.data?.blocked}
            >
              Close my account
            </Button>
            <Button variant="secondary" onClick={() => setClosing(false)}>
              Cancel
            </Button>
          </div>
        </form>
      )}
    </section>
  );
}
