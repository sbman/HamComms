import { useState } from 'react';
import {
  Button,
  EmptyState,
  ErrorState,
  FormMessage,
  LoadingState,
} from '../../components/ui/index.ts';
import { api, ApiError } from '../../lib/api.ts';
import { timeZoneAbbreviation } from '../../lib/format.ts';
import { useGearCategories } from '../../lib/profile.ts';
import { useEventChange, useStations } from '../../lib/events.ts';
import { StationCard, StationForm, type StationInput } from './station-parts.tsx';
import { useCurrentEvent } from './event-context.ts';

const smallKey =
  'focus-ring h-11 rounded border px-3 font-display text-xs font-semibold tracking-[0.08em] uppercase';

/** An event's stations and their required gear (FR-5, FR-6). */
export function StationsPage() {
  const event = useCurrentEvent();
  const stations = useStations(event.id);
  const manage = event.permissions.manage;
  const categories = useGearCategories();
  const [editing, setEditing] = useState<string | 'new' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const add = useEventChange(event.id, (input: StationInput) =>
    api(`/api/v1/events/${event.id}/stations`, { method: 'POST', body: input }),
  );
  const update = useEventChange(event.id, ({ id, ...input }: StationInput & { id: string }) =>
    api(`/api/v1/events/${event.id}/stations/${id}`, { method: 'PUT', body: input }),
  );
  const remove = useEventChange(event.id, (id: string) =>
    api(`/api/v1/events/${event.id}/stations/${id}`, { method: 'DELETE' }),
  );

  if (stations.isPending || (manage && categories.isPending)) return <LoadingState />;
  if (stations.isError)
    return (
      <ErrorState message="Couldn't load the stations." onRetry={() => void stations.refetch()} />
    );

  const formProps = {
    stations: stations.data,
    timeZone: event.timeZone,
    defaultDay: event.startDate,
    categories: categories.data ?? [],
    onCancel: () => setEditing(null),
  };

  return (
    <div className="flex max-w-3xl flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-text-soft">
          Times are event time ({timeZoneAbbreviation(event.timeZone, event.startDate)}).
        </p>
        {manage && editing === null && (
          <Button onClick={() => setEditing('new')}>Add station</Button>
        )}
      </div>
      {error && <FormMessage tone="error">{error}</FormMessage>}
      {editing === 'new' && (
        <StationForm
          {...formProps}
          onSave={async (input) => {
            await add.mutateAsync(input);
            setEditing(null);
          }}
        />
      )}
      {stations.data.length === 0 ? (
        editing !== 'new' && (
          <EmptyState title="No stations yet">
            {manage ? 'Add the event’s aid stations, checkpoints and net control.' : null}
          </EmptyState>
        )
      ) : (
        <>
          {/* Keeps the heading levels in order: the cards use h3 (NFR-1.3). */}
          <h2 className="sr-only">Stations</h2>
          <ul aria-label="Stations" className="flex flex-col gap-3">
            {stations.data.map((station) =>
              editing === station.id ? (
                <li key={station.id}>
                  <StationForm
                    {...formProps}
                    station={station}
                    onSave={async (input) => {
                      await update.mutateAsync({ ...input, id: station.id });
                      setEditing(null);
                    }}
                  />
                </li>
              ) : (
                <StationCard
                  key={station.id}
                  station={station}
                  timeZone={event.timeZone}
                  actions={
                    manage && (
                      <>
                        <button
                          type="button"
                          className={`${smallKey} border-line text-text`}
                          onClick={() => setEditing(station.id)}
                        >
                          Edit <span className="sr-only">{station.name}</span>
                        </button>
                        <button
                          type="button"
                          className={`${smallKey} border-alert text-alert`}
                          onClick={() => {
                            setError(null);
                            if (
                              window.confirm(`Remove station ${station.number}, ${station.name}?`)
                            )
                              remove.mutate(station.id, {
                                onError: (e) =>
                                  setError(
                                    e instanceof ApiError
                                      ? e.message
                                      : 'The station could not be removed.',
                                  ),
                              });
                          }}
                        >
                          Remove <span className="sr-only">{station.name}</span>
                        </button>
                      </>
                    )
                  }
                />
              ),
            )}
          </ul>
        </>
      )}
    </div>
  );
}
