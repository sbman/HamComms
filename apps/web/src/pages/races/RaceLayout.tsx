import { Link, Outlet, useParams } from 'react-router';
import { ErrorState, LoadingState, SoftkeyBar, SoftkeyLink } from '../../components/ui/index.ts';
import { ApiError } from '../../lib/api.ts';
import { useSession } from '../../lib/auth.ts';
import { formatRaceDates, timeZoneAbbreviation } from '../../lib/format.ts';
import { useRace } from '../../lib/races.ts';
import { NotFoundPage } from '../NotFoundPage.tsx';
import { PageHeader } from '../PageHeader.tsx';
import { RaceStatusTag } from './race-parts.tsx';

/** One race, with its sections switched by softkeys (Style Guide §6.2). */
export function RaceLayout() {
  const { id = '' } = useParams();
  const race = useRace(id);
  const { data: user } = useSession();

  if (race.isPending) return <LoadingState />;
  if (race.isError) {
    if (race.error instanceof ApiError && race.error.status === 404) return <NotFoundPage />;
    return <ErrorState message="Couldn't load this race." onRetry={() => void race.refetch()} />;
  }
  const r = race.data;
  const base = `/races/${r.id}`;
  // Everyone sees the first five; the rest depend on the viewer's part in the race.
  const sections = [
    { path: '', label: 'Overview' },
    { path: '/stations', label: 'Stations' },
    { path: '/frequencies', label: 'Frequencies' },
    { path: '/documentation', label: 'Docs' },
    { path: '/guidelines', label: 'Guidelines' },
    ...(r.permissions.viewStaffing ? [{ path: '/coverage', label: 'Coverage' }] : []),
    ...(r.permissions.manage ? [{ path: '/requests', label: 'Requests' }] : []),
    ...(r.permissions.viewTeam ? [{ path: '/team', label: 'Team' }] : []),
    ...(r.permissions.viewTeam ? [{ path: '/schedule', label: 'Schedule' }] : []),
    ...(user?.kind === 'operator' ? [{ path: '/reports', label: 'Reports' }] : []),
    ...(user?.kind === 'operator' ? [{ path: '/request', label: 'My request' }] : []),
  ];

  return (
    <>
      <p className="mb-2 print:hidden">
        <Link to="/races" className="focus-ring text-sm text-accent-text underline">
          ← All races
        </Link>
      </p>
      <PageHeader title={r.name}>
        <span className="flex flex-wrap items-center gap-3">
          <span className="font-readout text-text">
            {formatRaceDates(r.startDate, r.endDate)} ·{' '}
            {timeZoneAbbreviation(r.timeZone, r.startDate)}
          </span>
          <RaceStatusTag status={r.status} />
        </span>
      </PageHeader>
      {r.archived && (
        <p
          role="status"
          className="mb-4 max-w-5xl rounded border border-dashed border-label p-3 text-text-soft print:hidden"
        >
          <span className="label-caps mr-2">Archived</span>
          This race is read-only. An Administrator can unarchive it from the Overview.
        </p>
      )}
      <nav aria-label="Race sections" className="mb-6 max-w-5xl print:hidden">
        <SoftkeyBar label="Race sections" wrap>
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
