import { Navigate, useParams } from 'react-router';

/** FR-22.1: `/mine/assignments/:id` from earlier links goes to its new address. */
export function OldAssignmentAddress() {
  const { assignmentId } = useParams();
  return <Navigate to={`/home/assignments/${assignmentId ?? ''}`} replace />;
}
