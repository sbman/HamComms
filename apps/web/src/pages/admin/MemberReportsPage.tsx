import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';
import {
  Button,
  EmptyState,
  ErrorState,
  FormMessage,
  LoadingState,
  Panel,
  TextAreaField,
} from '../../components/ui/index.ts';
import { api, ApiError } from '../../lib/api.ts';
import { PageHeader } from '../PageHeader.tsx';

interface MemberReportView {
  id: string;
  subjectType: 'event' | 'group' | 'member';
  subjectId: string | null;
  subjectLabel: string;
  explanation: string;
  reporter: string;
  createdAt: string;
  resolvedAt: string | null;
  resolvedBy: string | null;
  resolution: string | null;
}

const KEY = ['member-reports'] as const;

function subjectLink(r: MemberReportView) {
  if (!r.subjectId) return r.subjectLabel;
  const to =
    r.subjectType === 'event'
      ? `/events/${r.subjectId}`
      : r.subjectType === 'group'
        ? `/groups/${r.subjectId}`
        : `/admin/operators/${r.subjectId}`;
  return (
    <Link to={to} className="focus-ring text-accent-text underline">
      {r.subjectLabel}
    </Link>
  );
}

function ReportCard({ report: r }: { report: MemberReportView }) {
  const queryClient = useQueryClient();
  const [resolution, setResolution] = useState('');
  const resolve = useMutation({
    mutationFn: () =>
      api(`/api/v1/admin/member-reports/${r.id}/resolve`, {
        method: 'POST',
        body: { resolution },
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: KEY }),
  });
  const headingId = `member-report-${r.id}`;
  return (
    <li aria-labelledby={headingId}>
      <Panel variant="item" as="div">
        <h2 id={headingId} className="font-semibold">
          <span className="label-caps mr-2">{r.subjectType}</span>
          {subjectLink(r)}
        </h2>
        <p className="text-sm text-text-soft">
          From {r.reporter}, {new Date(r.createdAt).toLocaleString()}
        </p>
        <p className="whitespace-pre-line">{r.explanation}</p>
        {r.resolvedAt ? (
          <p className="text-sm">
            Dealt with by {r.resolvedBy ?? 'an Administrator'}: {r.resolution}
          </p>
        ) : (
          <form
            className="flex flex-col gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              resolve.mutate();
            }}
          >
            {resolve.isError && (
              <FormMessage tone="error">
                {resolve.error instanceof ApiError ? resolve.error.message : 'Not saved.'}
              </FormMessage>
            )}
            <TextAreaField
              label="What was done"
              rows={2}
              value={resolution}
              onChange={(e) => setResolution(e.target.value)}
            />
            <div>
              <Button
                type="submit"
                variant="secondary"
                disabled={!resolution.trim() || resolve.isPending}
              >
                Mark dealt with
              </Button>
            </div>
          </form>
        )}
      </Panel>
    </li>
  );
}

/** FR-21.5: reports from members about events, groups or members. */
export function MemberReportsPage() {
  const [all, setAll] = useState(false);
  const reports = useQuery({
    queryKey: [...KEY, all],
    queryFn: async ({ signal }) =>
      (
        await api<{ reports: MemberReportView[] }>(
          `/api/v1/admin/member-reports${all ? '?all=true' : ''}`,
          { signal },
        )
      ).reports,
  });
  return (
    <>
      <PageHeader title="Reports from members">
        Members report events, groups or members here, for example misuse of contact details. Look
        into each one, then note what was done.
      </PageHeader>
      <label className="mb-4 flex min-h-11 items-center gap-3">
        <input
          type="checkbox"
          className="focus-ring size-5 accent-[var(--ro-accent-fill)]"
          checked={all}
          onChange={(e) => setAll(e.target.checked)}
        />
        Include reports already dealt with
      </label>
      {reports.isPending ? (
        <LoadingState />
      ) : reports.isError ? (
        <ErrorState message="Couldn’t load the reports." onRetry={() => void reports.refetch()} />
      ) : reports.data.length === 0 ? (
        <EmptyState title="No reports waiting" />
      ) : (
        <Panel as="div" className="max-w-3xl">
          <ul className="flex flex-col gap-4">
            {reports.data.map((r) => (
              <ReportCard key={r.id} report={r} />
            ))}
          </ul>
        </Panel>
      )}
    </>
  );
}
