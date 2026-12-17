import { REPORT_SECTIONS } from '@hamcomms/shared';
import { useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import { ErrorState, FormMessage, LoadingState } from '../../components/ui/index.ts';
import { useArchiveChange } from '../../lib/admin.ts';
import { ApiError } from '../../lib/api.ts';
import { useSession } from '../../lib/auth.ts';
import { formatFileSize, formatEventDates } from '../../lib/format.ts';
import { useReport, useReportActions } from '../../lib/reports.ts';
import { NotFoundPage } from '../NotFoundPage.tsx';
import { PageHeader } from '../PageHeader.tsx';

/** Read an after-action report; its author can attach files and edit within the window (FR-13). */
export function ReportPage() {
  const { reportId = '' } = useParams();
  const location = useLocation();
  const report = useReport(reportId);
  const actions = useReportActions();
  const archive = useArchiveChange();
  const navigate = useNavigate();
  const { data: user } = useSession();
  const input = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState<{ tone: 'error' | 'success'; text: string } | null>(
    (location.state as { message?: string } | null)?.message
      ? { tone: 'success', text: (location.state as { message: string }).message }
      : null,
  );

  if (report.isPending) return <LoadingState />;
  if (report.isError) {
    if (report.error instanceof ApiError && report.error.status === 404) return <NotFoundPage />;
    return (
      <ErrorState message="Couldn't load this report." onRetry={() => void report.refetch()} />
    );
  }
  const r = report.data;
  const fail = (e: unknown, fallback: string) =>
    setMessage({ tone: 'error', text: e instanceof ApiError ? e.message : fallback });

  return (
    <>
      <p className="mb-2">
        <Link to="/reports" className="focus-ring text-sm text-accent-text underline">
          ← All reports
        </Link>
      </p>
      <PageHeader title={r.station ? r.station.label : 'Event report'}>
        <Link to={`/events/${r.event.id}`} className="focus-ring text-accent-text underline">
          {r.event.name}
        </Link>
        , {formatEventDates(r.event.startDate, r.event.startDate)} · by{' '}
        {r.author
          ? `${r.author.fullName}${r.author.callsign ? ` (${r.author.callsign})` : ''}`
          : 'a former member'}
      </PageHeader>
      <article aria-label="Report" className="flex max-w-3xl flex-col gap-6">
        {message && <FormMessage tone={message.tone}>{message.text}</FormMessage>}
        {r.canEdit && (
          <div className="flex flex-wrap items-center gap-3">
            <Link
              to={`/reports/${r.id}/edit`}
              className="focus-ring inline-flex h-11 items-center rounded border border-accent-text px-5 font-display text-sm tracking-[0.1em] text-accent-text uppercase"
            >
              Edit report
            </Link>
            <p className="text-sm text-text-soft">
              You can change it until {new Date(r.editableUntil).toLocaleDateString()}.
            </p>
          </div>
        )}
        {REPORT_SECTIONS.map(({ key, label }) => (
          <section key={key} aria-label={label} className="flex flex-col gap-2">
            <h2 className="label-caps">{label}</h2>
            <p className="whitespace-pre-line">
              {r[key] ?? <span className="text-text-soft">Nothing written.</span>}
            </p>
          </section>
        ))}
        <section aria-label="Attachments" className="flex flex-col gap-2">
          <h2 className="label-caps">Attachments</h2>
          {r.files.length === 0 ? (
            <p className="text-text-soft">None.</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {r.files.map((f) => (
                <li key={f.id} className="flex flex-wrap items-center gap-3">
                  <a
                    className="focus-ring text-accent-text underline"
                    href={`/api/v1/reports/${r.id}/files/${f.id}`}
                    download
                  >
                    {f.name}
                  </a>
                  <span className="font-readout text-sm text-text-soft">
                    {formatFileSize(f.sizeBytes)}
                  </span>
                  {r.canEdit && (
                    <button
                      type="button"
                      className="focus-ring key-face h-11 px-3 font-display text-xs font-semibold tracking-[0.08em] text-alert uppercase"
                      onClick={() => {
                        if (window.confirm(`Remove ${f.name}?`))
                          actions.detach.mutate(
                            { id: r.id, fileId: f.id },
                            { onError: (e) => fail(e, 'The file could not be removed.') },
                          );
                      }}
                    >
                      Remove <span className="sr-only">{f.name}</span>
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
          {r.canEdit && (
            <div className="flex flex-col gap-2">
              <label htmlFor="report-file" className="label-caps">
                Attach a photo, log or document
              </label>
              <input
                id="report-file"
                ref={input}
                type="file"
                aria-describedby="report-file-hint"
                className="focus-ring text-sm"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  setMessage(null);
                  actions.attach.mutate(
                    { id: r.id, file },
                    {
                      onSuccess: () =>
                        setMessage({ tone: 'success', text: `${file.name} attached.` }),
                      onError: (err) => fail(err, 'The file could not be attached.'),
                      onSettled: () => {
                        if (input.current) input.current.value = '';
                      },
                    },
                  );
                }}
              />
              <p id="report-file-hint" className="text-sm text-text-soft">
                PDF, images, plain text, or Word, Excel, PowerPoint and OpenDocument files.
              </p>
              {actions.attach.isPending && <p className="text-sm">Uploading…</p>}
            </div>
          )}
        </section>
        {user?.isAdmin && (
          <p>
            <button
              type="button"
              className="focus-ring key-face h-11 px-4 font-display text-xs font-semibold tracking-[0.08em] uppercase"
              disabled={archive.isPending}
              onClick={() => {
                if (
                  !window.confirm(
                    'Archive this report? It leaves the report lists; you can unarchive it from Administration › Archive.',
                  )
                )
                  return;
                archive.mutate(
                  { type: 'reports', ids: [r.id], archived: true },
                  {
                    onSuccess: () => void navigate('/reports'),
                    onError: (e) => fail(e, 'The report could not be archived.'),
                  },
                );
              }}
            >
              Archive report
            </button>
          </p>
        )}
        <p className="text-sm text-text-soft">
          Submitted {new Date(r.submittedAt).toLocaleString()}
          {r.updatedAt !== r.submittedAt &&
            `, last changed ${new Date(r.updatedAt).toLocaleString()}`}
          .
        </p>
      </article>
    </>
  );
}
