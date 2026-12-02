import { useQuery } from '@tanstack/react-query';
import {
  EmptyState,
  ErrorState,
  LoadingState,
  Readout,
  ReadoutItem,
} from '../components/ui/index.ts';
import { fetchHealth } from '../lib/api.ts';
import { PageHeader } from './PageHeader.tsx';

function SystemStatus() {
  const health = useQuery({
    queryKey: ['health'],
    queryFn: ({ signal }) => fetchHealth(signal),
    retry: false,
  });

  if (health.isPending) return <LoadingState label="Checking system status" />;
  if (health.isError) {
    return (
      <ErrorState
        title="API unreachable"
        message="The RaceOrg server didn't respond. Check that the API is running."
        onRetry={() => void health.refetch()}
      />
    );
  }
  return (
    <Readout
      label="System status"
      value={health.data.status === 'ok' ? 'ONLINE' : 'DEGRADED'}
      size="md"
    >
      <ReadoutItem label="API" value={health.data.status.toUpperCase()} />
      <ReadoutItem label="Database" value={health.data.database.toUpperCase()} />
    </Readout>
  );
}

export function MinePage() {
  return (
    <>
      <PageHeader title="My assignments" />
      <div className="flex max-w-3xl flex-col gap-6">
        <EmptyState title="No assignments yet">
          Your stations, times and team appear here once you're assigned to a race. (Phase 7)
        </EmptyState>
        <section aria-labelledby="status-heading" className="flex flex-col gap-3">
          <h2 id="status-heading" className="label-caps">
            System status
          </h2>
          <SystemStatus />
        </section>
      </div>
    </>
  );
}
