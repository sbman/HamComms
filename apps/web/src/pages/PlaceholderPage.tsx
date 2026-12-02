import { EmptyState } from '../components/ui/index.ts';
import { PageHeader } from './PageHeader.tsx';

/** Stand-in for sections built in later phases. */
export function PlaceholderPage({
  title,
  phase,
  description,
}: {
  title: string;
  phase: number;
  description: string;
}) {
  return (
    <>
      <PageHeader title={title} />
      <div className="max-w-3xl">
        <EmptyState title="Coming soon">
          {description} (Phase {phase})
        </EmptyState>
      </div>
    </>
  );
}
