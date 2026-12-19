import { useState } from 'react';
import { Link } from 'react-router';
import { Button, EmptyState, ErrorState, LoadingState, Panel } from '../../components/ui/index.ts';
import { useMyHistory, useMyHistoryChange } from '../../lib/history.ts';
import { EntryForm } from '../admin/OperatorHistory.tsx';
import { PageHeader } from '../PageHeader.tsx';
import { HistoryList } from './history-parts.tsx';

/** My History (FR-14.2): events and stations worked, including archived events. */
export function HistoryPage() {
  const history = useMyHistory();
  const { add, remove } = useMyHistoryChange();
  const [adding, setAdding] = useState(false);
  return (
    <>
      <p className="mb-2">
        <Link to="/home" className="focus-ring text-sm text-accent-text underline">
          ← Home
        </Link>
      </p>
      <PageHeader title="My history">Events you’ve worked, newest first.</PageHeader>
      <div className="flex max-w-3xl flex-col gap-4">
        {adding ? (
          <EntryForm
            label="Add an event worked elsewhere"
            onCancel={() => setAdding(false)}
            onSave={async (input) => {
              await add.mutateAsync(input);
              setAdding(false);
            }}
          />
        ) : (
          <div>
            <Button variant="secondary" onClick={() => setAdding(true)}>
              Add an event worked elsewhere
            </Button>
            <p className="mt-2 text-sm text-text-soft">
              Events you worked outside HamComms; they’re shown as self-reported.
            </p>
          </div>
        )}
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
          <Panel as="div">
            <HistoryList
              entries={history.data}
              actions={(e) =>
                e.source === 'self' && (
                  <button
                    type="button"
                    className="focus-ring key-face h-11 px-3 font-display text-xs font-semibold tracking-[0.08em] text-alert uppercase"
                    onClick={() => {
                      if (window.confirm(`Remove ${e.eventName} from your history?`))
                        remove.mutate(e.id);
                    }}
                  >
                    Remove <span className="sr-only">{e.eventName}</span>
                  </button>
                )
              }
            />
          </Panel>
        )}
      </div>
    </>
  );
}
