import { useQuery } from '@tanstack/react-query';
import {
  EmptyState,
  ErrorState,
  LoadingState,
  Readout,
  ReadoutItem,
} from '../components/ui/index.ts';
import { Link } from 'react-router';
import { fetchHealth } from '../lib/api.ts';
import { useSession } from '../lib/auth.ts';
import { todayIso } from '../lib/calendar.ts';
import { formatRaceDates } from '../lib/format.ts';
import { useMyRequests } from '../lib/requests.ts';
import { PageHeader } from './PageHeader.tsx';
import { RequestStatusTag } from './requests/request-parts.tsx';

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

/** Your requests to work races, newest race first, with their status (FR-10.8). */
function MyRequests() {
  const requests = useMyRequests();
  const today = todayIso();

  if (requests.isPending) return <LoadingState label="Loading your requests" />;
  if (requests.isError)
    return (
      <ErrorState message="Couldn't load your requests." onRetry={() => void requests.refetch()} />
    );
  if (requests.data.length === 0)
    return (
      <EmptyState title="No requests yet">
        Find a race on the{' '}
        <Link to="/calendar" className="focus-ring text-accent-text underline underline-offset-4">
          calendar
        </Link>{' '}
        and request to work it.
      </EmptyState>
    );
  return (
    <ul aria-label="My requests" className="flex flex-col gap-3">
      {requests.data.map((r) => {
        const past = r.endDate < today;
        return (
          <li key={r.id} className={`lcd flex flex-col gap-2 p-4 ${past ? 'opacity-80' : ''}`}>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <Link
                to={`/races/${r.raceId}/request`}
                className="focus-ring font-display text-lg font-bold tracking-[0.04em] text-accent-text uppercase underline-offset-4 hover:underline"
              >
                {r.raceName}
              </Link>
              <RequestStatusTag status={r.status} availability={r.availability} />
            </div>
            <p className="font-readout text-text">
              {formatRaceDates(r.startDate, r.endDate)}
              {past && <span className="label-caps ml-2">Past</span>}
            </p>
            {r.status !== 'withdrawn' && r.availability !== 'not_available' && (
              <p className="text-text-soft">
                {r.stations.length === 0
                  ? 'Any station'
                  : `Stations: ${r.stations
                      .map((s) => `${String(s.number).padStart(2, '0')} ${s.name}`)
                      .join(', ')}${r.anyStation ? ', then any station' : ''}`}
              </p>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export function MinePage() {
  const { data: user } = useSession();
  return (
    <>
      <PageHeader title="Mine" />
      <div className="flex max-w-3xl flex-col gap-6">
        <section aria-labelledby="assignments-heading" className="flex flex-col gap-3">
          <h2 id="assignments-heading" className="label-caps">
            My assignments
          </h2>
          <EmptyState title="No assignments yet">
            Your stations, times and team appear here once you're assigned to a race.
          </EmptyState>
        </section>
        {user?.kind === 'operator' && (
          <section aria-labelledby="requests-heading" className="flex flex-col gap-3">
            <h2 id="requests-heading" className="label-caps">
              My requests
            </h2>
            <MyRequests />
          </section>
        )}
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
