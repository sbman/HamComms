import { Link } from 'react-router';
import { EmptyState, ErrorState, LoadingState } from '../../components/ui/index.ts';
import { useReportOptions, useReports } from '../../lib/reports.ts';
import { ReportCard } from '../reports/report-parts.tsx';
import { useCurrentEvent } from './event-context.ts';
import { Section } from './event-parts.tsx';

const keyLink =
  'focus-ring inline-flex h-11 items-center rounded px-4 font-display text-sm font-bold tracking-[0.1em] uppercase';

/** This event's after-action reports, and the ones you can write (FR-13). */
export function EventReportsPage() {
  const event = useCurrentEvent();
  const options = useReportOptions(event.id);
  const reports = useReports({ eventId: event.id });

  return (
    <div className="flex max-w-3xl flex-col gap-6">
      {options.data && (options.data.stations.length > 0 || options.data.eventLevel.allowed) && (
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
                        to={`/events/${event.id}/reports/new?station=${s.id}`}
                        className={`${keyLink} bg-accent text-on-accent`}
                      >
                        Write a report: {label}
                      </Link>
                    )}
                  </li>
                );
              })}
              {options.data.eventLevel.allowed && (
                <li>
                  {options.data.eventLevel.reportId ? (
                    <Link
                      to={`/reports/${options.data.eventLevel.reportId}`}
                      className={`${keyLink} border border-accent-text text-accent-text`}
                    >
                      Your event report
                    </Link>
                  ) : (
                    <Link
                      to={`/events/${event.id}/reports/new`}
                      className={`${keyLink} bg-accent text-on-accent`}
                    >
                      Write an event report
                    </Link>
                  )}
                </li>
              )}
            </ul>
          )}
        </Section>
      )}
      <Section title="Reports for this event">
        {reports.isPending || options.isPending ? (
          <LoadingState />
        ) : reports.isError ? (
          <ErrorState message="Couldn't load the reports." onRetry={() => void reports.refetch()} />
        ) : reports.data.total === 0 ? (
          <EmptyState title="No reports yet">Reports can be written from event day.</EmptyState>
        ) : (
          <ul aria-label="Reports for this event" className="flex flex-col gap-3">
            {reports.data.reports.map((r) => (
              <ReportCard key={r.id} report={r} showEvent={false} />
            ))}
          </ul>
        )}
      </Section>
    </div>
  );
}
