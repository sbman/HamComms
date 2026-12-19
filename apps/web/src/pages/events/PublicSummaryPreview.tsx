import { useState } from 'react';
import { ErrorState, LoadingState, Panel } from '../../components/ui/index.ts';
import { usePublicSummaryPreview } from '../../lib/search.ts';
import { PublicSummaryCard } from '../public/PublicSummaryCard.tsx';

/** FR-4.15: the event's public summary exactly as visitors see it, for its managers. */
export function PublicSummaryPreview({ eventId }: { eventId: string }) {
  const [open, setOpen] = useState(false);
  const preview = usePublicSummaryPreview(eventId, open);
  return (
    <Panel as="div">
      <details onToggle={(e) => setOpen(e.currentTarget.open)}>
        <summary className="focus-ring label-caps cursor-pointer">Public summary</summary>
        <div className="mt-3 flex flex-col gap-3">
          {!open ? null : preview.isPending ? (
            <LoadingState />
          ) : preview.isError ? (
            <ErrorState
              message="Couldn't load the summary."
              onRetry={() => void preview.refetch()}
            />
          ) : (
            <>
              <p className="text-sm">
                {preview.data.listed
                  ? 'Visitors see this on the public page. It never shows the event’s name, exact dates, place, stations or people.'
                  : `Not on the public page: ${preview.data.reason} If it were, visitors would see this.`}
              </p>
              <PublicSummaryCard summary={preview.data.summary} as="div" />
            </>
          )}
        </div>
      </details>
    </Panel>
  );
}
