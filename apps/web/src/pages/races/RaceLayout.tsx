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

  return (
    <>
      <p className="mb-2">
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
      <nav aria-label="Race sections" className="mb-6 max-w-3xl">
        <SoftkeyBar label="Race sections" wrap>
          <SoftkeyLink to={base} end fkey="F1" label="Overview" />
          <SoftkeyLink to={`${base}/stations`} fkey="F2" label="Stations" />
          <SoftkeyLink to={`${base}/frequencies`} fkey="F3" label="Frequencies" />
          <SoftkeyLink to={`${base}/documentation`} fkey="F4" label="Docs" />
          <SoftkeyLink to={`${base}/guidelines`} fkey="F5" label="Guidelines" />
          {user?.kind === 'operator' && (
            <SoftkeyLink to={`${base}/request`} fkey="F6" label="Request" />
          )}
        </SoftkeyBar>
      </nav>
      <Outlet context={r} />
    </>
  );
}
