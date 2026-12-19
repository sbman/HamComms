import { ErrorState, LoadingState, Panel } from '../../components/ui/index.ts';
import { usePolicy } from '../../lib/policies.ts';
import { PageHeader } from '../PageHeader.tsx';

/** FR-21.1: the policies, readable by anyone, signed in or not. */
export function PolicyPage({ kind }: { kind: 'terms' | 'privacy' }) {
  const policy = usePolicy(kind);
  const title = kind === 'terms' ? 'Terms of use' : 'Privacy policy';
  return (
    <div className="max-w-3xl">
      <PageHeader title={title}>
        {policy.data &&
          `Version ${policy.data.version}, published ${new Date(policy.data.publishedAt).toLocaleDateString()}.`}
      </PageHeader>
      {policy.isPending ? (
        <LoadingState />
      ) : policy.isError ? (
        <ErrorState
          message={`Couldn't load the ${title.toLowerCase()}.`}
          onRetry={() => void policy.refetch()}
        />
      ) : (
        // Sanitized on the server before it was stored (TR-5.15).
        <Panel as="div">
          <article className="rich-text" dangerouslySetInnerHTML={{ __html: policy.data.body }} />
        </Panel>
      )}
    </div>
  );
}
