import { zodResolver } from '@hookform/resolvers/zod';
import { REPORT_SECTIONS, reportUpdateSchema, type ReportDetail } from '@hamcomms/shared';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import type { z } from 'zod';
import {
  Button,
  ErrorState,
  FormMessage,
  LoadingState,
  TextAreaField,
} from '../../components/ui/index.ts';
import { applyServerErrors } from '../../lib/auth.ts';
import { useReport, useReportActions, useReportOptions } from '../../lib/reports.ts';
import { PageHeader } from '../PageHeader.tsx';
import { useCurrentEvent } from '../events/event-context.ts';

type Sections = z.input<typeof reportUpdateSchema>;

const HINTS: Record<keyof Sections, string> = {
  wentWell: 'Coverage, equipment and procedures that worked.',
  issues: 'Radio problems, dead spots, missing gear, logistics.',
  recommendations: 'What to change next time.',
};

function SectionsForm({
  initial,
  submitLabel,
  onSave,
  cancelTo,
}: {
  initial?: Pick<ReportDetail, 'wentWell' | 'issues' | 'recommendations'>;
  submitLabel: string;
  onSave: (values: z.output<typeof reportUpdateSchema>) => Promise<void>;
  cancelTo: string;
}) {
  const [message, setMessage] = useState<string | null>(null);
  const form = useForm<Sections, unknown, z.output<typeof reportUpdateSchema>>({
    resolver: zodResolver(reportUpdateSchema),
    defaultValues: {
      wentWell: initial?.wentWell ?? '',
      issues: initial?.issues ?? '',
      recommendations: initial?.recommendations ?? '',
    },
  });
  const { errors, isSubmitting } = form.formState;
  return (
    <form
      noValidate
      aria-label="After-action report"
      className="lcd flex max-w-3xl flex-col gap-5 p-5"
      onSubmit={form.handleSubmit(async (values) => {
        setMessage(null);
        try {
          await onSave(values);
        } catch (error) {
          setMessage(applyServerErrors(error, form.setError));
        }
      })}
    >
      {message && <FormMessage tone="error">{message}</FormMessage>}
      {REPORT_SECTIONS.map(({ key, label }) => (
        <TextAreaField
          key={key}
          label={label}
          hint={HINTS[key]}
          rows={6}
          error={errors[key]?.message}
          {...form.register(key)}
        />
      ))}
      <p className="text-sm text-text-soft">
        You can attach photos, logs or documents after submitting.
      </p>
      <div className="flex flex-wrap gap-3">
        <Button type="submit" disabled={isSubmitting}>
          {submitLabel}
        </Button>
        <Link
          to={cancelTo}
          className="focus-ring inline-flex h-11 items-center rounded border border-accent-text px-5 font-display text-sm tracking-[0.1em] text-accent-text uppercase"
        >
          Cancel
        </Link>
      </div>
    </form>
  );
}

/** Write a report for a station you worked, or an event-level report (FR-13.1–13.3, FR-13.7). */
export function NewReportPage() {
  const event = useCurrentEvent();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const options = useReportOptions(event.id);
  const { create } = useReportActions();
  const stationId = params.get('station');

  if (options.isPending) return <LoadingState />;
  if (options.isError)
    return (
      <ErrorState message="Couldn't load the report." onRetry={() => void options.refetch()} />
    );
  const station = options.data.stations.find((s) => s.id === stationId);
  const eventLevel = stationId === null && options.data.eventLevel.allowed;
  const existing = station
    ? station.reportId
    : eventLevel
      ? options.data.eventLevel.reportId
      : null;
  const back = `/events/${event.id}/reports`;

  if (options.data.reason) return <FormMessage tone="error">{options.data.reason}</FormMessage>;
  if (!station && !eventLevel)
    return (
      <FormMessage tone="error">
        You can report only on a station you worked
        {options.data.eventLevel.allowed ? ', or on the whole event' : ''}.
      </FormMessage>
    );
  if (existing)
    return (
      <p>
        You already wrote this report.{' '}
        <Link to={`/reports/${existing}`} className="focus-ring text-accent-text underline">
          Open your report
        </Link>
      </p>
    );

  return (
    <section aria-labelledby="new-report" className="flex flex-col gap-4">
      <h2
        id="new-report"
        className="font-display text-lg font-bold tracking-[0.06em] text-accent-text uppercase"
      >
        {station
          ? `Report: ${String(station.number).padStart(2, '0')} ${station.name}`
          : 'Event report'}
      </h2>
      <SectionsForm
        submitLabel="Submit report"
        cancelTo={back}
        onSave={async (values) => {
          const { id } = await create.mutateAsync({
            eventId: event.id,
            stationId: station?.id ?? null,
            ...values,
          });
          await navigate(`/reports/${id}`, { state: { message: 'Report submitted.' } });
        }}
      />
    </section>
  );
}

/** Change your report while the edit window is open (FR-13.4). */
export function EditReportPage() {
  const { reportId = '' } = useParams();
  const navigate = useNavigate();
  const report = useReport(reportId);
  const { update } = useReportActions();
  if (report.isPending) return <LoadingState />;
  if (report.isError)
    return (
      <ErrorState message="Couldn't load this report." onRetry={() => void report.refetch()} />
    );
  const r = report.data;
  return (
    <>
      <PageHeader title={`Edit: ${r.station ? r.station.label : 'Event report'}`}>
        {r.event.name}
      </PageHeader>
      {r.canEdit ? (
        <SectionsForm
          initial={r}
          submitLabel="Save report"
          cancelTo={`/reports/${r.id}`}
          onSave={async (values) => {
            await update.mutateAsync({ id: r.id, ...values });
            await navigate(`/reports/${r.id}`, { state: { message: 'Report saved.' } });
          }}
        />
      ) : (
        <FormMessage tone="error">This report can no longer be changed.</FormMessage>
      )}
    </>
  );
}
