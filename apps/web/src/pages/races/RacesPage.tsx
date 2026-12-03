import { Link } from 'react-router';
import { EmptyState, ErrorState, LoadingState } from '../../components/ui/index.ts';
import { useSession } from '../../lib/auth.ts';
import { formatRaceDates } from '../../lib/format.ts';
import { useRaces } from '../../lib/races.ts';
import { PageHeader } from '../PageHeader.tsx';
import { RaceStatusTag } from './race-parts.tsx';

/** Races the user can see (FR-4.9), soonest first. */
export function RacesPage() {
  const { data: user } = useSession();
  const races = useRaces();

  return (
    <>
      <PageHeader title="Races">
        {user?.kind === 'organizer'
          ? 'The races you are linked to.'
          : 'Race details, stations, documentation and guidelines.'}
      </PageHeader>
      {user?.isAdmin && (
        <p className="mb-6">
          <Link
            to="/races/new"
            className="focus-ring inline-flex h-11 items-center rounded bg-accent px-5 font-display text-sm font-bold tracking-[0.1em] text-on-accent uppercase"
          >
            New race
          </Link>
        </p>
      )}
      {races.isPending ? (
        <LoadingState />
      ) : races.isError ? (
        <ErrorState message="Couldn't load the races." onRetry={() => void races.refetch()} />
      ) : races.data.length === 0 ? (
        <EmptyState title="No races yet">
          {user?.isAdmin ? 'Create the first race to get started.' : 'Races will appear here.'}
        </EmptyState>
      ) : (
        <ul aria-label="Races" className="grid max-w-5xl gap-3 lg:grid-cols-2">
          {races.data.map((race) => (
            <li key={race.id} className="lcd flex flex-col gap-2 p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <Link
                  to={`/races/${race.id}`}
                  className="focus-ring font-display text-xl font-bold tracking-[0.04em] text-accent-text uppercase underline-offset-4 hover:underline"
                >
                  {race.name}
                </Link>
                <RaceStatusTag status={race.status} />
              </div>
              <p className="font-readout text-text">
                {formatRaceDates(race.startDate, race.endDate)}
              </p>
              {race.venue && <p className="text-text-soft">{race.venue}</p>}
              <p className="label-caps">
                {race.stationCount} {race.stationCount === 1 ? 'station' : 'stations'} ·{' '}
                {race.slotCount} {race.slotCount === 1 ? 'slot' : 'slots'}
                {race.myRoles.includes('coordinator') && ' · You coordinate'}
              </p>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
