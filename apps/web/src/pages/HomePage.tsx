import { HOME_LIST_LENGTH, type HomeData } from '@hamcomms/shared';
import { useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  EmptyState,
  ErrorState,
  LoadingState,
  Panel,
  Readout,
  ReadoutItem,
} from '../components/ui/index.ts';
import { Link } from 'react-router';
import { useHome } from '../lib/home.ts';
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
        to={`/home/assignments/${a.id}`}
        className="focus-ring flex flex-col rounded border border-line-subtle bg-panel p-4 underline-offset-4 hover:underline"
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
    <ShowAll
      label="My requests"
      items={requests.data}
      render={(r) => {
        const past = r.endDate < today;
        return (
          <li
            key={r.id}
            className={`flex flex-col gap-2 rounded border border-line-subtle bg-panel p-4 ${past ? 'opacity-80' : ''}`}
          >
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
      }}
    />
  );
}

const moreLink =
  'focus-ring key-face inline-flex h-11 items-center px-4 font-display text-xs font-semibold tracking-[0.08em] uppercase';
const textLink = 'focus-ring text-accent-text underline underline-offset-4';
const itemPanel = 'flex flex-col gap-1 rounded border border-line-subtle bg-panel p-4';

/**
 * FR-22.8: the first five items of a list, with "Show all" for the rest.
 * The list is named for screen readers by `label`.
 */
function ShowAll<T>({
  label,
  items,
  render,
}: {
  label: string;
  items: T[];
  render: (item: T) => ReactNode;
}) {
  const [all, setAll] = useState(false);
  const shown = all ? items : items.slice(0, HOME_LIST_LENGTH);
  return (
    <div className="flex flex-col gap-2">
      <ul aria-label={label} className="flex flex-col gap-2">
        {shown.map(render)}
      </ul>
      {items.length > HOME_LIST_LENGTH && (
        <div>
          <button
            type="button"
            className={moreLink}
            aria-expanded={all}
            onClick={() => setAll(!all)}
          >
            {all ? 'Show fewer' : `Show all ${items.length}`}{' '}
            <span className="sr-only">({label})</span>
          </button>
        </div>
      )}
    </div>
  );
}

const roleNames: Record<string, string> = {
  owner: 'Event Administrator',
  coordinator: 'Coordinator',
  organizer: 'Event Organizer',
};

/** FR-22.2, FR-18.6: what needs the member's answer. */
function ToAnswer({ data }: { data: HomeData['invitationsReceived'] | undefined }) {
  const vouching = useVouchRequests();
  const vouchCount = vouching.data?.length ?? 0;
  const events = data?.events ?? [];
  const groups = data?.groups ?? [];
  if (events.length + groups.length + vouchCount === 0) return null;
  return (
    <Panel heading="To answer">
      <ul aria-label="Things to answer" className="flex flex-col gap-2">
        {vouchCount > 0 && (
          <li className={itemPanel}>
            <span>
              {vouchCount === 1
                ? `${vouching.data![0]!.fullName} asked you to vouch for them.`
                : `${vouchCount} people asked you to vouch for them.`}
            </span>
            <Link to="/vouch" className={textLink}>
              Vouch or decline
            </Link>
          </li>
        )}
        {events.map((e) => (
          <li key={e.invitationId} className={itemPanel}>
            <span>
              {e.invitedBy ? `${e.invitedBy} invited you to work ` : 'You’re invited to work '}
              <strong>{e.eventName}</strong>, {formatEventDates(e.startDate, e.endDate)}.
            </span>
            <Link to={`/events/${e.eventId}`} className={textLink}>
              Ask to work it, or decline <span className="sr-only">({e.eventName})</span>
            </Link>
          </li>
        ))}
        {groups.map((g) => (
          <li key={g.groupId} className={itemPanel}>
            <span>
              {g.invitedBy ? `${g.invitedBy} invited you to join ` : 'You’re invited to join '}
              <strong>{g.groupName}</strong>
              {g.verifiedClub ? ' (verified club)' : ''}.
            </span>
            <Link to={`/groups/${g.groupId}`} className={textLink}>
              Accept or decline <span className="sr-only">({g.groupName})</span>
            </Link>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

/** FR-22.4: upcoming events the member manages, or is linked to as Event Organizer. */
function EventsManaged({ list }: { list: HomeData['eventsManaged'] }) {
  return (
    <Panel
      heading="Events I manage"
      action={
        <Link to="/events/mine" className={textLink}>
          See all <span className="sr-only">events I manage</span>
        </Link>
      }
    >
      {list.total === 0 ? (
        <p className="text-text-soft">No upcoming events. Create one from Events.</p>
      ) : (
        <ShowAll
          label="Events I manage"
          items={list.items}
          render={(e) => (
            <li key={e.id} className={itemPanel}>
              <Link
                to={`/events/${e.id}`}
                className="focus-ring font-display font-bold tracking-[0.04em] text-accent-text uppercase underline-offset-4 hover:underline"
              >
                {e.name}
              </Link>
              <span className="font-readout">{formatEventDates(e.startDate, e.endDate)}</span>
              <span className="text-text-soft">
                {e.roles.map((r) => roleNames[r] ?? r).join(', ')} ·{' '}
                {e.openPositions > 0
                  ? `${e.openPositions} ${e.openPositions === 1 ? 'operator' : 'operators'} still needed`
                  : 'No operators needed right now'}
              </span>
            </li>
          )}
        />
      )}
    </Panel>
  );
}

const sentKinds: Record<string, string> = {
  join: 'To join',
  event: 'To work',
  group: 'To join group',
};

/** FR-22.6: invitations the member sent that are still open. */
function InvitationsSent({ list }: { list: HomeData['invitationsSent'] }) {
  return (
    <Panel heading="Invitations I’ve sent">
      {list.total === 0 ? (
        <p className="text-text-soft">None waiting for an answer.</p>
      ) : (
        <ShowAll
          label="Invitations I’ve sent"
          items={list.items}
          render={(i) => (
            <li key={`${i.kind}-${i.id}`} className={itemPanel}>
              <span>
                <strong>{i.to}</strong>: {sentKinds[i.kind]} {i.for}
              </span>
              <span className="text-sm text-text-soft">
                Sent {new Date(i.sentAt).toLocaleDateString()}
                {i.expiresAt
                  ? `; the link works until ${new Date(i.expiresAt).toLocaleDateString()}`
                  : ''}
              </span>
              <Link to={i.link} className={textLink}>
                Resend or withdraw <span className="sr-only">(invitation to {i.to})</span>
              </Link>
            </li>
          )}
        />
      )}
    </Panel>
  );
}

/** FR-22.7: the member's groups. */
function MyGroups({ list }: { list: HomeData['groups'] }) {
  return (
    <Panel
      heading="My groups"
      action={
        <Link to="/groups" className={textLink}>
          See all <span className="sr-only">groups</span>
        </Link>
      }
    >
      {list.total === 0 ? (
        <p className="text-text-soft">
          You’re not in a group yet.{' '}
          <Link to="/groups" className={textLink}>
            Find one
          </Link>
          .
        </p>
      ) : (
        <ShowAll
          label="My groups"
          items={list.items}
          render={(g) => (
            <li key={g.id} className={itemPanel}>
              <Link
                to={`/groups/${g.id}`}
                className="focus-ring font-display font-bold tracking-[0.04em] text-accent-text uppercase underline-offset-4 hover:underline"
              >
                {g.name}
              </Link>
              <span className="text-text-soft">
                {g.kind === 'club' ? 'Verified club' : 'Team'} ·{' '}
                {g.role === 'manager' ? 'Group Manager' : 'Member'}
                {g.waitingRequests
                  ? ` · ${g.waitingRequests} ${g.waitingRequests === 1 ? 'request' : 'requests'} to join waiting`
                  : ''}
              </span>
            </li>
          )}
        />
      )}
    </Panel>
  );
}

/** FR-22.1–FR-22.9: the member's starting page. */
export function HomePage() {
  const { data: user } = useSession();
  const home = useHome();
  const operator = user?.kind === 'operator';
  const managesEvents = (home.data?.eventsManaged.total ?? 0) > 0 || !!user?.isEventAdmin;
  return (
    <>
      <PageHeader title="Home" />
      <div className="flex max-w-3xl flex-col gap-6">
        {operator && (
          <nav aria-label="More of mine" className="flex flex-wrap gap-2">
            <Link to="/home/history" className={moreLink}>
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
        {operator && <ToAnswer data={home.data?.invitationsReceived} />}
        <Panel heading="My assignments">
          <MyAssignments />
        </Panel>
        {home.data && managesEvents && <EventsManaged list={home.data.eventsManaged} />}
        {operator && (
          <Panel heading="My requests">
            <MyRequests />
          </Panel>
        )}
        {home.isError && (
          <ErrorState
            message="Couldn't load your invitations and groups."
            onRetry={() => void home.refetch()}
          />
        )}
        {home.data && operator && <InvitationsSent list={home.data.invitationsSent} />}
        {home.data && operator && <MyGroups list={home.data.groups} />}
        {user?.isAdmin && (
          <Panel heading="System status">
            <SystemStatus />
          </Panel>
        )}
      </div>
    </>
  );
}
