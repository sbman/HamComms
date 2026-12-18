import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { Button, ErrorState, FormMessage, LoadingState } from '../../components/ui/index.ts';
import { api, ApiError } from '../../lib/api.ts';
import { SESSION_KEY } from '../../lib/auth.ts';
import { PageHeader } from '../PageHeader.tsx';
import { usePolicy } from '../../lib/policies.ts';

/** FR-21.2: the terms of use changed; members accept the new version to carry on. */
export function AcceptTermsPage() {
  const terms = usePolicy('terms');
  const [accepted, setAccepted] = useState(false);
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const accept = useMutation({
    mutationFn: (version: number) =>
      api('/api/v1/terms/accept', { method: 'POST', body: { version } }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: SESSION_KEY });
      void navigate('/mine', { replace: true });
    },
    onError: () => void terms.refetch(),
  });
  if (terms.isPending) return <LoadingState />;
  if (terms.isError)
    return (
      <ErrorState message="Couldn't load the terms of use." onRetry={() => void terms.refetch()} />
    );
  return (
    <div className="flex max-w-3xl flex-col gap-5">
      <PageHeader title="The terms of use have changed">
        Please read version {terms.data.version} and accept it to carry on using HamComms. See also
        the{' '}
        <Link to="/privacy" className="focus-ring text-accent-text underline">
          privacy policy
        </Link>
        .
      </PageHeader>
      <article
        aria-label={`Terms of use, version ${terms.data.version}`}
        className="lcd rich-text max-h-[28rem] overflow-y-auto p-5"
        tabIndex={0}
        dangerouslySetInnerHTML={{ __html: terms.data.body }}
      />
      {accept.isError && (
        <FormMessage tone="error">
          {accept.error instanceof ApiError ? accept.error.message : 'That didn’t work.'}
        </FormMessage>
      )}
      <label className="flex min-h-11 items-center gap-3">
        <input
          type="checkbox"
          className="focus-ring size-5 accent-[var(--ro-accent-fill)]"
          checked={accepted}
          onChange={(e) => setAccepted(e.target.checked)}
        />
        I have read and accept the terms of use (version {terms.data.version}).
      </label>
      <div>
        <Button
          disabled={!accepted || accept.isPending}
          onClick={() => accept.mutate(terms.data.version)}
        >
          Accept and continue
        </Button>
      </div>
    </div>
  );
}
