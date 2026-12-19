import { useMutation, useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router';
import { Button, ErrorState, FormMessage, LoadingState, Panel } from '../../components/ui/index.ts';
import { api, ApiError } from '../../lib/api.ts';

interface Confirmation {
  clubName: string;
  applicant: string | null;
  answered: 'confirmed' | 'denied' | null;
  open: boolean;
}

/**
 * FR-17.18: the club's representative confirms or denies, from the emailed
 * link, that the club is involved in the group. No account needed.
 */
export function ClubConfirmationPage() {
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const info = useQuery({
    queryKey: ['club-confirmation', token],
    enabled: token !== '',
    queryFn: ({ signal }) =>
      api<Confirmation>(`/api/v1/club-confirmations?token=${encodeURIComponent(token)}`, {
        signal,
      }),
  });
  const answer = useMutation({
    mutationFn: (value: 'confirmed' | 'denied') =>
      api('/api/v1/club-confirmations', { method: 'POST', body: { token, answer: value } }),
    onSuccess: () => void info.refetch(),
  });

  if (!token || info.isError)
    return (
      <ErrorState
        title="This link isn’t valid"
        message="Check that you used the whole link from the email."
      />
    );
  if (info.isPending) return <LoadingState />;
  const c = info.data;

  return (
    <div className="flex flex-col gap-5">
      <h1 className="font-display text-2xl font-bold tracking-[0.04em] text-accent-text uppercase">
        {c.clubName}
      </h1>
      <Panel as="div">
        <p>
          {c.applicant ?? 'A member'} asked for a group on HamComms, a site where amateur radio
          operators volunteer communications for public events, to be shown as {c.clubName}. Is the
          club involved?
        </p>
        {c.answered ? (
          <FormMessage tone="success">
            Thank you. You answered:{' '}
            {c.answered === 'confirmed' ? 'the club is involved' : 'the club is not involved'}.
            {c.open ? ' You can change your answer below.' : ''}
          </FormMessage>
        ) : null}
        {answer.isError && (
          <FormMessage tone="error">
            {answer.error instanceof ApiError ? answer.error.message : 'That didn’t work.'}
          </FormMessage>
        )}
        {c.open && (
          <div className="flex flex-wrap gap-3">
            <Button disabled={answer.isPending} onClick={() => answer.mutate('confirmed')}>
              Yes, the club is involved
            </Button>
            <Button
              variant="secondary"
              disabled={answer.isPending}
              onClick={() => answer.mutate('denied')}
            >
              No, it isn’t
            </Button>
          </div>
        )}
      </Panel>
    </div>
  );
}
