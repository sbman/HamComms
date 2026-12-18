import { useState } from 'react';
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
import { formatOpenHours, formatEventDates } from '../lib/format.ts';
import { useVouchRequests } from '../lib/invitation-requests.ts';
import { useMyRequests } from '../lib/requests.ts';
import { useMyAssignments } from '../lib/staffing.ts';
import { AssignmentDisplay } from './assignments/AssignmentDisplay.tsx';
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
        message="The HamComms server didn't respond. Check that the API is running."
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

/** Your next assignment in full, then the others (FR-11.5, Style Guide §8). */
function MyAssignments() {
  const assignments = useMyAssignments();
  const [now] = useState(() => Date.now());
  if (assignments.isPending) return <LoadingState label="Loading your assignments" />;
  if (assignments.isError)
    return (
      <ErrorState
        message="Couldn't load your assignments."
        onRetry={() => void assignments.refetch()}
      />
    );
  const upcoming = assignments.data.filter((a) => Date.parse(a.endsAt) >= now);
  const past = assignments.data.filter((a) => Date.parse(a.endsAt) < now).reverse();
  if (assignments.data.length === 0)
    return (
      <EmptyState title="No assignments yet">
        Your stations, times and team appear here once you're assigned to an event.
      </EmptyState>
    );
  const [next, ...later] = upcoming;
  const line = (a: (typeof assignments.data)[number]) => (
    <li key={a.id}>
      <Link
        to={`/mine/assignments/${a.id}`}
        className="focus-ring flex flex-col rounded border border-line-subtle bg-lcd p-3 underline-offset-4 hover:underline"
      >
        <span className="font-display font-bold tracking-[0.04em] text-accent-text uppercase">
          {a.event.name}: {String(a.station.number).padStart(2, '0')} {a.station.name}
        </span>
        <span className="font-readout text-sm">
          {formatOpenHours(a.startsAt, a.endsAt, a.event.timeZone)}
        </span>
      </Link>
    </li>
  );
  return (
    <div className="flex flex-col gap-4">
      {next ? (
        <AssignmentDisplay assignment={next} />
      ) : (
        <p className="text-text-soft">No upcoming assignments.</p>
      )}
      {later.length > 0 && (
        <ul aria-label="Later assignments" className="flex flex-col gap-2">
          {later.map(line)}
        </ul>
      )}
      {past.length > 0 && (
        <details>
          <summary className="focus-ring label-caps cursor-pointer">
            Past assignments ({past.length})
          </summary>
          <ul aria-label="Past assignments" className="mt-2 flex flex-col gap-2">
            {past.map(line)}
          </ul>
        </details>
      )}
    </div>
  );
}

/** Your requests to work events, newest event first, with their status (FR-10.8). */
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
        Find an event on the{' '}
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
                to={`/events/${r.eventId}/request`}
                className="focus-ring font-display text-lg font-bold tracking-[0.04em] text-accent-text uppercase underline-offset-4 hover:underline"
              >
                {r.eventName}
              </Link>
              <RequestStatusTag status={r.status} availability={r.availability} />
            </div>
            <p className="font-readout text-text">
              {formatEventDates(r.startDate, r.endDate)}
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

const moreLink =
  'focus-ring key-face inline-flex h-11 items-center px-4 font-display text-xs font-semibold tracking-[0.08em] uppercase';

/** FR-18.6: someone named this member to vouch for them. */
function VouchNotice() {
  const requests = useVouchRequests();
  const n = requests.data?.length ?? 0;
  if (n === 0) return null;
  return (
    <p className="lcd p-4">
      {n === 1
        ? `${requests.data![0]!.fullName} asked you to vouch for them.`
        : `${n} people asked you to vouch for them.`}{' '}
      <Link to="/vouch" className="focus-ring text-accent-text underline">
        Vouch or decline
      </Link>
    </p>
  );
}

export function MinePage() {
  const { data: user } = useSession();
  return (
    <>
      <PageHeader title="Mine" />
      <div className="flex max-w-3xl flex-col gap-6">
        {user?.kind === 'operator' && <VouchNotice />}
        {user?.kind === 'operator' && (
          <nav aria-label="More of mine" className="flex flex-wrap gap-2">
            <Link to="/mine/history" className={moreLink}>
              My history
            </Link>
            <Link to="/reports" className={moreLink}>
              After-action reports
            </Link>
            <Link to="/admin/invitations" className={moreLink}>
              Invite people
            </Link>
          </nav>
        )}
        <section aria-labelledby="assignments-heading" className="flex flex-col gap-3">
          <h2 id="assignments-heading" className="label-caps">
            My assignments
          </h2>
          <MyAssignments />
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
