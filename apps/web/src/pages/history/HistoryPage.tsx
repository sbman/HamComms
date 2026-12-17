import { Link } from 'react-router';
import { EmptyState, ErrorState, LoadingState } from '../../components/ui/index.ts';
import { useMyHistory } from '../../lib/history.ts';
import { PageHeader } from '../PageHeader.tsx';
import { HistoryList } from './history-parts.tsx';

/** My History (FR-14.2): events and stations worked, including archived events. */
export function HistoryPage() {
  const history = useMyHistory();
  return (
    <>
      <p className="mb-2">
        <Link to="/mine" className="focus-ring text-sm text-accent-text underline">
          ← Mine
        </Link>
      </p>
      <PageHeader title="My history">Events you’ve worked, newest first.</PageHeader>
      <div className="max-w-3xl">
        {history.isPending ? (
          <LoadingState />
        ) : history.isError ? (
          <ErrorState
            message="Couldn't load your history."
            onRetry={() => void history.refetch()}
          />
        ) : history.data.length === 0 ? (
          <EmptyState title="No events yet">
            Events appear here once they’re marked complete.
          </EmptyState>
        ) : (
          <HistoryList entries={history.data} />
        )}
      </div>
    </>
  );
}
