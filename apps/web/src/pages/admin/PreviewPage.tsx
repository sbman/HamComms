import {
  PREVIEW_DATA_LABELS,
  PREVIEW_ROLE_LABELS,
  previewNeedsRace,
  type PreviewData,
  type PreviewRole,
} from '@raceorg/shared';
import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import {
  Button,
  ErrorState,
  FormMessage,
  LoadingState,
  Select,
} from '../../components/ui/index.ts';
import { ApiError } from '../../lib/api.ts';
import { useSession } from '../../lib/auth.ts';
import { formatRaceDates } from '../../lib/format.ts';
import { useEndPreview, usePreviewOptions, useStartPreview } from '../../lib/preview.ts';
import { PageHeader } from '../PageHeader.tsx';

const ROLE_HELP: Record<PreviewRole, string> = {
  operator: 'Races, requests to work, assignments, reports and their own profile.',
  coordinator: 'Everything an Operator sees, plus managing one race: stations, requests, staffing.',
  organizer: 'One race, read-only: details, stations, staffing and the schedule.',
  admin: 'Every screen, including administration.',
};

/**
 * Administrator role preview (FR-1.13): see RaceOrg as each role sees it,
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
  const [raceId, setRaceId] = useState(current?.data === 'live' ? (current.raceId ?? '') : '');
  const [error, setError] = useState<string | null>(null);

  if (options.isPending) return <LoadingState />;
  if (options.isError)
    return (
      <ErrorState
        message="Couldn't load the preview options."
        onRetry={() => void options.refetch()}
      />
    );

  const { races, sampleAvailable } = options.data;
  const dataChoice: PreviewData = role === 'admin' ? 'sample' : data;
  const needsRace = previewNeedsRace(role, dataChoice);
  const dataOptions = (role === 'admin' ? (['sample'] as const) : (['live', 'sample'] as const))
    .filter((d) => d === 'live' || sampleAvailable)
    .map((d) => ({ value: d, label: PREVIEW_DATA_LABELS[d] }));

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    if (needsRace && !raceId) {
      setError('Choose a race.');
      return;
    }
    start.mutate(
      { role, data: dataChoice, raceId: needsRace ? raceId : null },
      {
        onSuccess: () => void navigate(role === 'organizer' ? '/races' : '/mine'),
        onError: (err) =>
          setError(err instanceof ApiError ? err.message : 'The preview could not start.'),
      },
    );
  };

  return (
    <>
      <PageHeader title="Role preview">
        See RaceOrg as another role sees it. A preview is read-only: nothing can be changed until
        you end it. Live data shows the real races and people, as that role would see them, through
        your own account. Sample data shows made-up people and races.
      </PageHeader>

      {current && (
        <div className="mb-6 flex max-w-xl flex-wrap items-center gap-3">
          <p className="text-text">
            You are previewing {PREVIEW_ROLE_LABELS[current.role]}
            {current.raceName ? ` (${current.raceName})` : ''} with{' '}
            {PREVIEW_DATA_LABELS[current.data].toLowerCase()}.
          </p>
          <Button
            variant="secondary"
            disabled={end.isPending}
            onClick={() => end.mutate(undefined, { onSuccess: () => void navigate('/mine') })}
          >
            End preview
          </Button>
        </div>
      )}

      <form onSubmit={submit} className="flex max-w-xl flex-col gap-5" noValidate>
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
        {needsRace && (
          <Select
            label="Race"
            value={raceId}
            onChange={(e) => setRaceId(e.target.value)}
            {...(error === 'Choose a race.' ? { error } : {})}
            options={[
              { value: '', label: 'Choose a race' },
              ...races.map((r) => ({
                value: r.id,
                label: `${r.name} (${formatRaceDates(r.startDate, r.startDate)})`,
              })),
            ]}
          />
        )}
        {error && error !== 'Choose a race.' && <FormMessage tone="error">{error}</FormMessage>}
        <div>
          <Button type="submit" disabled={start.isPending}>
            {current ? 'Switch preview' : 'Start preview'}
          </Button>
        </div>
      </form>
    </>
  );
}
