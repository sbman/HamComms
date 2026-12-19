import {
  PREVIEW_DATA_LABELS,
  PREVIEW_ROLE_LABELS,
  previewNeedsEvent,
  type PreviewData,
  type PreviewRole,
} from '@hamcomms/shared';
import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import {
  Button,
  ErrorState,
  FormMessage,
  LoadingState,
  Panel,
  Select,
} from '../../components/ui/index.ts';
import { ApiError } from '../../lib/api.ts';
import { useSession } from '../../lib/auth.ts';
import { formatEventDates } from '../../lib/format.ts';
import { useEndPreview, usePreviewOptions, useStartPreview } from '../../lib/preview.ts';
import { PageHeader } from '../PageHeader.tsx';

const ROLE_HELP: Record<PreviewRole, string> = {
  operator: 'Events, requests to work, assignments, reports and their own profile.',
  coordinator:
    'Everything an Operator sees, plus managing one event: stations, requests, staffing.',
  organizer: 'One event, read-only: details, stations, staffing and the schedule.',
  eventadmin:
    'Everything an Operator sees, plus creating events and running the events they own. With live data, the events you own, if any.',
  admin: 'Every screen, including administration.',
};

/**
 * Administrator role preview (FR-1.13): see HamComms as each role sees it,
 * with live or sample data. Read-only while it lasts.
 */
export function PreviewPage() {
  const { data: user } = useSession();
  const options = usePreviewOptions();
  const start = useStartPreview();
  const end = useEndPreview();
  const navigate = useNavigate();
  const current = user?.preview;
  const [role, setRole] = useState<PreviewRole>(current?.role ?? 'operator');
  const [data, setData] = useState<PreviewData>(current?.data ?? 'live');
  const [eventId, setEventId] = useState(current?.data === 'live' ? (current.eventId ?? '') : '');
  const [error, setError] = useState<string | null>(null);

  if (options.isPending) return <LoadingState />;
  if (options.isError)
    return (
      <ErrorState
        message="Couldn't load the preview options."
        onRetry={() => void options.refetch()}
      />
    );

  const { events, sampleAvailable } = options.data;
  const dataChoice: PreviewData = role === 'admin' ? 'sample' : data;
  const needsEvent = previewNeedsEvent(role, dataChoice);
  const dataOptions = (role === 'admin' ? (['sample'] as const) : (['live', 'sample'] as const))
    .filter((d) => d === 'live' || sampleAvailable)
    .map((d) => ({ value: d, label: PREVIEW_DATA_LABELS[d] }));

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    if (needsEvent && !eventId) {
      setError('Choose an event.');
      return;
    }
    start.mutate(
      { role, data: dataChoice, eventId: needsEvent ? eventId : null },
      {
        onSuccess: () => void navigate(role === 'organizer' ? '/events' : '/home'),
        onError: (err) =>
          setError(err instanceof ApiError ? err.message : 'The preview could not start.'),
      },
    );
  };

  return (
    <>
      <PageHeader title="Role preview">
        See HamComms as another role sees it. A preview is read-only: nothing can be changed until
        you end it. Live data shows the real events and people, as that role would see them, through
        your own account. Sample data shows made-up people and events.
      </PageHeader>

      {current && (
        <div className="mb-6 flex max-w-xl flex-wrap items-center gap-3">
          <p className="text-text">
            You are previewing {PREVIEW_ROLE_LABELS[current.role]}
            {current.eventName ? ` (${current.eventName})` : ''} with{' '}
            {PREVIEW_DATA_LABELS[current.data].toLowerCase()}.
          </p>
          <Button
            variant="secondary"
            disabled={end.isPending}
            onClick={() => end.mutate(undefined, { onSuccess: () => void navigate('/home') })}
          >
            End preview
          </Button>
        </div>
      )}

      <Panel as="div" className="max-w-xl">
        <form onSubmit={submit} className="flex flex-col gap-5" noValidate>
          <Select
            label="Role"
            value={role}
            onChange={(e) => setRole(e.target.value as PreviewRole)}
            hint={ROLE_HELP[role]}
            options={(Object.keys(PREVIEW_ROLE_LABELS) as PreviewRole[]).map((r) => ({
              value: r,
              label:
                r === 'admin' ? `${PREVIEW_ROLE_LABELS[r]} (sample data)` : PREVIEW_ROLE_LABELS[r],
            }))}
          />
          <Select
            label="Data"
            value={dataChoice}
            onChange={(e) => setData(e.target.value as PreviewData)}
            options={dataOptions}
          />
          {needsEvent && (
            <Select
              label="Event"
              value={eventId}
              onChange={(e) => setEventId(e.target.value)}
              {...(error === 'Choose an event.' ? { error } : {})}
              options={[
                { value: '', label: 'Choose an event' },
                ...events.map((r) => ({
                  value: r.id,
                  label: `${r.name} (${formatEventDates(r.startDate, r.startDate)})`,
                })),
              ]}
            />
          )}
          {error && error !== 'Choose an event.' && <FormMessage tone="error">{error}</FormMessage>}
          <div>
            <Button type="submit" disabled={start.isPending}>
              {current ? 'Switch preview' : 'Start preview'}
            </Button>
          </div>
        </form>
      </Panel>
    </>
  );
}
