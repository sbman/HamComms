import { Link, useParams } from 'react-router';
import { ErrorState, LoadingState } from '../../components/ui/index.ts';
import { useMyAssignments } from '../../lib/staffing.ts';
import { NotFoundPage } from '../NotFoundPage.tsx';
import { PageHeader } from '../PageHeader.tsx';
import { AssignmentDisplay } from './AssignmentDisplay.tsx';

/** One of your assignments, full screen (FR-11.5). */
export function MyAssignmentPage() {
  const { assignmentId } = useParams();
  const assignments = useMyAssignments();
  if (assignments.isPending) return <LoadingState />;
  if (assignments.isError)
    return (
      <ErrorState
        message="Couldn't load your assignment."
        onRetry={() => void assignments.refetch()}
      />
    );
  const assignment = assignments.data.find((a) => a.id === assignmentId);
  if (!assignment) return <NotFoundPage />;
  return (
    <>
      <p className="mb-2">
        <Link to="/mine" className="focus-ring text-sm text-accent-text underline">
          ← Mine
        </Link>
      </p>
      <PageHeader title="My assignment" />
      <div className="max-w-xl">
        <AssignmentDisplay assignment={assignment} />
      </div>
    </>
  );
}
