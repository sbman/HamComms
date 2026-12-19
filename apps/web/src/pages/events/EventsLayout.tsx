import { Navigate, Outlet, useLocation, useSearchParams } from 'react-router';
import { LoadingState, SoftkeyBar, SoftkeyLink } from '../../components/ui/index.ts';
import { todayIso } from '../../lib/calendar.ts';
import { useMyEvents } from '../../lib/events.ts';
import { PageHeader } from '../PageHeader.tsx';

/**
 * The Events page (FR-19.5): My Events, Calendar and Event Search, switched
 * with section keys (Style Guide §6.2), each at its own address.
 */
export function EventsLayout() {
  return (
    <>
      <PageHeader title="Events" />
      <nav aria-label="Events sections" className="mb-6 max-w-xl">
        <SoftkeyBar label="Events sections">
          <SoftkeyLink to="/events/mine" fkey="F1" label="My Events" />
          <SoftkeyLink to="/events/calendar" fkey="F2" label="Calendar" />
          <SoftkeyLink to="/events/search" fkey="F3" label="Event Search" />
        </SoftkeyBar>
      </nav>
      <Outlet />
    </>
  );
}

/**
 * `/events` opens My Events, or Event Search for a member with no upcoming
 * events of their own (FR-19.5). A search address from before the tabs
 * (`/events?region=…`) keeps its filters.
 */
export function EventsStart() {
  const [params] = useSearchParams();
  const hasQuery = [...params.keys()].length > 0;
  const mine = useMyEvents(!hasQuery);
  if (hasQuery) return <Navigate to={`/events/search?${params.toString()}`} replace />;
  if (mine.isPending) return <LoadingState />;
  const today = todayIso();
  const upcoming = (mine.data ?? []).some((e) => e.endDate >= today);
  return <Navigate to={upcoming ? '/events/mine' : '/events/search'} replace />;
}

/** FR-19.5: an old address (`/calendar`, `/manage`) opens its tab, keeping the query string. */
export function MovedTo({ to }: { to: string }) {
  const { search } = useLocation();
  return <Navigate to={`${to}${search}`} replace />;
}
