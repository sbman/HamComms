import { Link } from 'react-router';
import { EmptyState, ErrorState, LoadingState } from '../../components/ui/index.ts';
import { useReportOptions, useReports } from '../../lib/reports.ts';
import { ReportCard } from '../reports/report-parts.tsx';
import { useCurrentRace } from './race-context.ts';
import { Section } from './race-parts.tsx';

const keyLink =
  'focus-ring inline-flex h-11 items-center rounded px-4 font-display text-sm font-bold tracking-[0.1em] uppercase';

/** This race's after-action reports, and the ones you can write (FR-13). */
export function RaceReportsPage() {
  const race = useCurrentRace();
  const options = useReportOptions(race.id);
  const reports = useReports({ raceId: race.id });

  return (
    <div className="flex max-w-3xl flex-col gap-6">
      {options.data && (options.data.stations.length > 0 || options.data.raceLevel.allowed) && (
        <Section title="Your reports">
          {options.data.reason ? (
            <p className="text-text-soft">{options.data.reason}</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {options.data.stations.map((s) => {
                const label = `${String(s.number).padStart(2, '0')} ${s.name}`;
                return (
                  <li key={s.id}>
                    {s.reportId ? (
                      <Link
                        to={`/reports/${s.reportId}`}
                        className={`${keyLink} border border-accent-text text-accent-text`}
                      >
                        Your report: {label}
                      </Link>
                    ) : (
                      <Link
                        to={`/races/${race.id}/reports/new?station=${s.id}`}
                        className={`${keyLink} bg-accent text-on-accent`}
                      >
                        Write a report: {label}
                      </Link>
                    )}
                  </li>
                );
              })}
              {options.data.raceLevel.allowed && (
                <li>
                  {options.data.raceLevel.reportId ? (
                    <Link
                      to={`/reports/${options.data.raceLevel.reportId}`}
                      className={`${keyLink} border border-accent-text text-accent-text`}
                    >
                      Your race report
                    </Link>
                  ) : (
                    <Link
                      to={`/races/${race.id}/reports/new`}
                      className={`${keyLink} bg-accent text-on-accent`}
                    >
                      Write a race report
                    </Link>
                  )}
                </li>
              )}
            </ul>
          )}
        </Section>
      )}
      <Section title="Reports for this race">
        {reports.isPending || options.isPending ? (
          <LoadingState />
        ) : reports.isError ? (
          <ErrorState message="Couldn't load the reports." onRetry={() => void reports.refetch()} />
        ) : reports.data.total === 0 ? (
          <EmptyState title="No reports yet">Reports can be written from race day.</EmptyState>
        ) : (
          <ul aria-label="Reports for this race" className="flex flex-col gap-3">
            {reports.data.reports.map((r) => (
              <ReportCard key={r.id} report={r} showRace={false} />
            ))}
          </ul>
        )}
      </Section>
    </div>
  );
}
