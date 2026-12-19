import { Link } from 'react-router';
import {
  Button,
  EmptyState,
  ErrorState,
  FormMessage,
  LoadingState,
  Panel,
} from '../../components/ui/index.ts';
import { ApiError } from '../../lib/api.ts';
import { useAnswerVouch, useVouchRequests } from '../../lib/invitation-requests.ts';
import { PageHeader } from '../PageHeader.tsx';

/** FR-18.6: people who named this member as someone who knows them. */
export function VouchPage() {
  const requests = useVouchRequests();
  const answer = useAnswerVouch();
  return (
    <>
      <PageHeader title="Vouch for someone">
        Vouch only for people you know and trust to volunteer responsibly. Vouching sends them an
        invitation at once, and your name is recorded as who approved them. If you don’t know them,
        decline: an Administrator will review the request instead.
      </PageHeader>
      {answer.isError && (
        <FormMessage tone="error">
          {answer.error instanceof ApiError ? answer.error.message : 'That didn’t work.'}
        </FormMessage>
      )}
      {requests.isPending ? (
        <LoadingState />
      ) : requests.isError ? (
        <ErrorState message="Couldn’t load the requests." onRetry={() => void requests.refetch()} />
      ) : requests.data.length === 0 ? (
        <EmptyState title="Nobody is waiting for you to vouch for them">
          <Link to="/home" className="focus-ring text-accent-text underline">
            Back to Home
          </Link>
        </EmptyState>
      ) : (
        <Panel as="div" className="max-w-3xl">
          <ul className="flex flex-col gap-4">
            {requests.data.map((r) => (
              <Panel key={r.id} variant="item" as="li">
                <h2 className="text-lg font-semibold">
                  {r.fullName} <span className="font-readout text-accent-text">{r.callsign}</span>
                </h2>
                <p className="text-sm text-text-soft">
                  Licensed in {regionName(r.countryCode)} · asked{' '}
                  {new Date(r.createdAt).toLocaleDateString()}
                </p>
                {r.note && <p className="whitespace-pre-line">{r.note}</p>}
                <div className="flex flex-wrap gap-3">
                  <Button
                    disabled={answer.isPending}
                    onClick={() => answer.mutate({ id: r.id, vouch: true })}
                  >
                    Vouch <span className="sr-only">for {r.fullName}</span>
                  </Button>
                  <Button
                    variant="secondary"
                    disabled={answer.isPending}
                    onClick={() => answer.mutate({ id: r.id, vouch: false })}
                  >
                    I don’t know them <span className="sr-only">({r.fullName})</span>
                  </Button>
                </div>
              </Panel>
            ))}
          </ul>
        </Panel>
      )}
    </>
  );
}

function regionName(code: string) {
  try {
    return new Intl.DisplayNames(undefined, { type: 'region' }).of(code) ?? code;
  } catch {
    return code;
  }
}
