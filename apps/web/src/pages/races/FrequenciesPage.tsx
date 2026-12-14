import type { RaceFrequencyBody } from '@raceorg/shared';
import { useState } from 'react';
import {
  Button,
  EmptyState,
  ErrorState,
  FormMessage,
  LoadingState,
} from '../../components/ui/index.ts';
import { api, ApiError } from '../../lib/api.ts';
import { useFrequencies, useRaceChange } from '../../lib/races.ts';
import { FrequencyCard, FrequencyForm } from './frequency-parts.tsx';
import { useCurrentRace } from './race-context.ts';

const smallKey =
  'focus-ring h-11 rounded border px-3 font-display text-xs font-semibold tracking-[0.08em] uppercase';

/** The race's radio frequencies (FR-4.12): primary first, any number of them. */
export function FrequenciesPage() {
  const race = useCurrentRace();
  const frequencies = useFrequencies(race.id);
  const manage = race.permissions.manage;
  const [editing, setEditing] = useState<string | 'new' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const base = `/api/v1/races/${race.id}/frequencies`;
  const add = useRaceChange(race.id, (input: RaceFrequencyBody) =>
    api(base, { method: 'POST', body: input }),
  );
  const update = useRaceChange(race.id, ({ id, ...input }: RaceFrequencyBody & { id: string }) =>
    api(`${base}/${id}`, { method: 'PUT', body: input }),
  );
  const remove = useRaceChange(race.id, (id: string) => api(`${base}/${id}`, { method: 'DELETE' }));

  if (frequencies.isPending) return <LoadingState />;
  if (frequencies.isError)
    return (
      <ErrorState
        message="Couldn't load the frequencies."
        onRetry={() => void frequencies.refetch()}
      />
    );

  return (
    <div className="flex max-w-3xl flex-col gap-4">
      {manage && editing === null && (
        <p>
          <Button onClick={() => setEditing('new')}>Add frequency</Button>
        </p>
      )}
      {error && <FormMessage tone="error">{error}</FormMessage>}
      {editing === 'new' && (
        <FrequencyForm
          onCancel={() => setEditing(null)}
          onSave={async (input) => {
            await add.mutateAsync(input);
            setEditing(null);
          }}
        />
      )}
      {frequencies.data.length === 0 ? (
        editing !== 'new' && (
          <EmptyState title="No frequencies yet">
            {manage
              ? 'Add the simplex and repeater frequencies for this race as they’re arranged.'
              : 'The race’s frequencies will be listed here once they’re arranged.'}
          </EmptyState>
        )
      ) : (
        <>
          {/* Keeps the heading levels in order: the cards use h3 (NFR-1.3). */}
          <h2 className="sr-only">Frequencies</h2>
          <ul aria-label="Frequencies" className="flex flex-col gap-3">
            {frequencies.data.map((f) => {
              const name = f.name ?? 'frequency';
              return editing === f.id ? (
                <li key={f.id}>
                  <FrequencyForm
                    frequency={f}
                    onCancel={() => setEditing(null)}
                    onSave={async (input) => {
                      await update.mutateAsync({ ...input, id: f.id });
                      setEditing(null);
                    }}
                  />
                </li>
              ) : (
                <FrequencyCard
                  key={f.id}
                  frequency={f}
                  actions={
                    manage && (
                      <>
                        <button
                          type="button"
                          className={`${smallKey} border-line text-text`}
                          onClick={() => setEditing(f.id)}
                        >
                          Edit <span className="sr-only">{name}</span>
                        </button>
                        <button
                          type="button"
                          className={`${smallKey} border-alert text-alert`}
                          onClick={() => {
                            setError(null);
                            if (window.confirm(`Remove ${name}?`))
                              remove.mutate(f.id, {
                                onError: (e) =>
                                  setError(
                                    e instanceof ApiError
                                      ? e.message
                                      : 'The frequency could not be removed.',
                                  ),
                              });
                          }}
                        >
                          Remove <span className="sr-only">{name}</span>
                        </button>
                      </>
                    )
                  }
                />
              );
            })}
          </ul>
        </>
      )}
    </div>
  );
}
