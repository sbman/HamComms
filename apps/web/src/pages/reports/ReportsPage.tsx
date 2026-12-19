import { useState } from 'react';
import { useSearchParams } from 'react-router';
import {
  Button,
  DisplayField,
  EmptyState,
  ErrorState,
  LoadingState,
  Panel,
  Select,
} from '../../components/ui/index.ts';
import { formatEventDates } from '../../lib/format.ts';
import { useReportFilters, useReports, type ReportFilterValues } from '../../lib/reports.ts';
import { PageHeader } from '../PageHeader.tsx';
import { ReportCard } from './report-parts.tsx';

const KEYS = ['eventId', 'stationId', 'authorId', 'from', 'until', 'q'] as const;

/** Every after-action report, filtered and searched (FR-13.5, FR-13.6, TR-4.8). */
export function ReportsPage() {
  const [params, setParams] = useSearchParams();
  const filters: ReportFilterValues = Object.fromEntries(
    KEYS.flatMap((k) => (params.get(k) ? [[k, params.get(k)!]] : [])),
  );
  const page = Math.max(1, Number(params.get('page')) || 1);
  const [search, setSearch] = useState(filters.q ?? '');
  const options = useReportFilters(filters.eventId);
  const reports = useReports({ ...filters, page });

  const set = (changes: Partial<Record<(typeof KEYS)[number] | 'page', string | undefined>>) =>
    setParams((current) => {
      const next = new URLSearchParams(current);
      for (const [k, v] of Object.entries(changes)) {
        if (v) next.set(k, v);
        else next.delete(k);
      }
      if (!('page' in changes)) next.delete('page');
      return next;
    });

  const total = reports.data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / (reports.data?.pageSize ?? 20)));

  return (
    <>
      <PageHeader title="Reports">After-action reports from every event, newest first.</PageHeader>
      <div className="flex max-w-5xl flex-col gap-6">
        <Panel as="div">
          <form
            role="search"
            aria-label="Find reports"
            className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
            onSubmit={(e) => {
              e.preventDefault();
              set({ q: search.trim() || undefined });
            }}
          >
            <div className="flex items-end gap-2 sm:col-span-2 lg:col-span-3">
              <div className="flex-1">
                <DisplayField
                  label="Search the text"
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  hint="For example: battery, repeater, canopy."
                />
              </div>
              <Button type="submit" className="mb-7">
                Search
              </Button>
            </div>
            <Select
              label="Event"
              value={filters.eventId ?? ''}
              onChange={(e) => set({ eventId: e.target.value || undefined, stationId: undefined })}
              options={[
                { value: '', label: 'All events' },
                ...(options.data?.events ?? []).map((r) => ({
                  value: r.id,
                  label: `${r.name} (${formatEventDates(r.startDate, r.startDate)})`,
                })),
              ]}
            />
            <Select
              label="Station"
              value={filters.stationId ?? ''}
              disabled={!filters.eventId}
              hint={filters.eventId ? undefined : 'Choose an event first.'}
              onChange={(e) => set({ stationId: e.target.value || undefined })}
              options={[
                { value: '', label: 'All stations' },
                ...(options.data?.stations ?? []).map((s) => ({ value: s.id, label: s.label })),
              ]}
            />
            <Select
              label="Author"
              value={filters.authorId ?? ''}
              onChange={(e) => set({ authorId: e.target.value || undefined })}
              options={[
                { value: '', label: 'Anyone' },
                ...(options.data?.authors ?? []).map((a) => ({
                  value: a.id,
                  label: a.callsign ? `${a.fullName} (${a.callsign})` : a.fullName,
                })),
              ]}
            />
            <DisplayField
              label="Event date from"
              type="date"
              value={filters.from ?? ''}
              onChange={(e) => set({ from: e.target.value || undefined })}
            />
            <DisplayField
              label="Event date until"
              type="date"
              value={filters.until ?? ''}
              onChange={(e) => set({ until: e.target.value || undefined })}
            />
            {params.size > 0 && (
              <div className="flex items-end">
                <Button
                  variant="secondary"
                  onClick={() => {
                    setSearch('');
                    setParams(new URLSearchParams());
                  }}
                >
                  Clear filters
                </Button>
              </div>
            )}
          </form>
        </Panel>

        {reports.isPending ? (
          <LoadingState />
        ) : reports.isError ? (
          <ErrorState message="Couldn't load the reports." onRetry={() => void reports.refetch()} />
        ) : total === 0 ? (
          <EmptyState title="No reports found">
            {params.size > 0
              ? 'Try fewer filters or other words.'
              : 'Reports appear here after events.'}
          </EmptyState>
        ) : (
          <Panel as="div">
            <section aria-label="Results" className="flex flex-col gap-3">
              <p aria-live="polite" className="label-caps">
                {total} {total === 1 ? 'report' : 'reports'}
              </p>
              <ul aria-label="Reports" className="flex flex-col gap-3">
                {reports.data.reports.map((r) => (
                  <ReportCard key={r.id} report={r} />
                ))}
              </ul>
              {pages > 1 && (
                <nav aria-label="Pages" className="flex items-center gap-3">
                  <Button
                    variant="secondary"
                    disabled={page <= 1}
                    onClick={() => set({ page: String(page - 1) })}
                  >
                    Previous <span className="sr-only">page</span>
                  </Button>
                  <span className="font-readout">
                    Page {page} of {pages}
                  </span>
                  <Button
                    variant="secondary"
                    disabled={page >= pages}
                    onClick={() => set({ page: String(page + 1) })}
                  >
                    Next <span className="sr-only">page</span>
                  </Button>
                </nav>
              )}
            </section>
          </Panel>
        )}
      </div>
    </>
  );
}
