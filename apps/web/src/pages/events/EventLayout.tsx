import { regionLabel } from '@hamcomms/shared';
import { Link, Outlet, useParams } from 'react-router';
import { ErrorState, LoadingState, SoftkeyBar, SoftkeyLink } from '../../components/ui/index.ts';
import { ApiError } from '../../lib/api.ts';
import { useSession } from '../../lib/auth.ts';
import { formatEventDates, timeZoneAbbreviation } from '../../lib/format.ts';
import { useEvent } from '../../lib/events.ts';
import { NotFoundPage } from '../NotFoundPage.tsx';
import { PageHeader } from '../PageHeader.tsx';
import { GroupLink } from '../groups/group-parts.tsx';
import { EventNotices } from './event-ownership.tsx';
import { Tag } from './event-parts.tsx';
import { EventStatusControl } from './event-status.tsx';

/** One event, with its sections switched by softkeys (Style Guide §6.2). */
export function EventLayout() {
  const { id = '' } = useParams();
  const event = useEvent(id);
  const { data: user } = useSession();

  if (event.isPending) return <LoadingState />;
  if (event.isError) {
    if (event.error instanceof ApiError && event.error.status === 404) return <NotFoundPage />;
    return <ErrorState message="Couldn't load this event." onRetry={() => void event.refetch()} />;
  }
  const r = event.data;
  const base = `/events/${r.id}`;
  // Everyone sees the first five; the rest depend on the viewer's part in the event.
  const sections = [
    { path: '', label: 'Overview' },
    { path: '/stations', label: 'Stations' },
    { path: '/frequencies', label: 'Frequencies' },
    { path: '/documentation', label: 'Docs' },
    { path: '/guidelines', label: 'Guidelines' },
    ...(r.permissions.viewStaffing ? [{ path: '/coverage', label: 'Coverage' }] : []),
    ...(r.permissions.manage ? [{ path: '/requests', label: 'Requests' }] : []),
    ...(r.permissions.manage ? [{ path: '/invitations', label: 'Invitations' }] : []),
    ...(r.permissions.viewTeam ? [{ path: '/team', label: 'Team' }] : []),
    ...(r.permissions.viewTeam ? [{ path: '/schedule', label: 'Schedule' }] : []),
    ...(user?.kind === 'operator' ? [{ path: '/reports', label: 'Reports' }] : []),
    ...(user?.kind === 'operator' ? [{ path: '/request', label: 'Request to Work' }] : []),
  ];

  return (
    <>
      <p className="mb-2 print:hidden">
        <Link to="/events" className="focus-ring text-sm text-accent-text underline">
          ← All events
        </Link>
      </p>
      <PageHeader title={r.name}>
        <span className="flex flex-wrap items-center gap-3">
          <span className="font-readout text-text">
            {formatEventDates(r.startDate, r.endDate)} ·{' '}
            {timeZoneAbbreviation(r.timeZone, r.startDate)}
          </span>
          <EventStatusControl
            eventId={r.id}
            eventName={r.name}
            status={r.status}
            canChange={r.permissions.manage && !r.archived}
            canCancel={r.permissions.administer && !r.archived}
          />
          {r.visibility === 'invite' && <Tag>Invite only</Tag>}
          {r.invited && <Tag tone="accent">Invited</Tag>}
        </span>
        <span className="mt-1 block text-text-soft">
          {[r.eventTypeName, regionLabel(r)].filter(Boolean).join(' · ')}
        </span>
        {r.ownerGroup && (
          <span className="mt-1 flex flex-wrap items-center gap-2 text-text-soft">
            Run by <GroupLink group={r.ownerGroup} />
          </span>
        )}
      </PageHeader>
      {r.archived && (
        <p
          role="status"
          className="mb-4 max-w-5xl rounded border border-dashed border-label p-3 text-text-soft print:hidden"
        >
          <span className="label-caps mr-2">Archived</span>
          This event is read-only. Its Event Administrator can unarchive it from the Overview.
        </p>
      )}
      {(r.suspension || (!r.owner && !r.archived)) && (
        <div role="status" className="mb-4 flex max-w-5xl flex-col gap-2 print:hidden">
          <EventNotices event={r} />
        </div>
      )}
      <nav aria-label="Event sections" className="mb-6 max-w-5xl print:hidden">
        <SoftkeyBar label="Event sections" wrap>
          {sections.map((section, i) => (
            <SoftkeyLink
              key={section.path}
              to={`${base}${section.path}`}
              end={section.path === ''}
              fkey={`F${i + 1}`}
              label={section.label}
            />
          ))}
        </SoftkeyBar>
      </nav>
      <Outlet context={r} />
    </>
  );
}
