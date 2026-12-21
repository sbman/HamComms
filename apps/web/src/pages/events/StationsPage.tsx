import { useState } from 'react';
import {
  Button,
  EmptyState,
  ErrorState,
  FormMessage,
  LoadingState,
  Panel,
  PointsMap,
} from '../../components/ui/index.ts';
import { useMapSource } from '../../lib/maps.ts';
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
  const mapSource = useMapSource();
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
    eventPoint:
      event.latitude !== null && event.longitude !== null
        ? { latitude: event.latitude, longitude: event.longitude }
        : null,
    onCancel: () => setEditing(null),
  };
  const located = stations.data.filter((s) => s.latitude !== null && s.longitude !== null);
  const mobileCount = stations.data.filter((s) => s.isMobile).length;

  return (
    <Panel
      heading="Stations"
      className="max-w-3xl"
      action={
        manage && editing === null && <Button onClick={() => setEditing('new')}>Add station</Button>
      }
    >
      <p className="text-text-soft">
        Times are event time ({timeZoneAbbreviation(event.timeZone, event.startDate)}).
      </p>
      {error && <FormMessage tone="error">{error}</FormMessage>}
      {/* FR-5.8: the stations with points, beside the list that names them all. */}
      {editing === null && located.length > 0 && (
        <div className="flex flex-col gap-2">
          <PointsMap
            source={mapSource}
            label={`Map of ${event.name}’s stations`}
            markers={located.map((s) => ({
              id: s.id,
              kind: s.isNetControl ? 'net' : 'station',
              label: String(s.number).padStart(2, '0'),
              title: `${String(s.number).padStart(2, '0')} ${s.name}`,
              latitude: s.latitude!,
              longitude: s.longitude!,
            }))}
          />
          {mapSource && (
            <p className="text-sm text-text-soft">
              {located.length} of {stations.data.length} stations on the map, by number
              {located.some((s) => s.isNetControl) ? '; Net Control ringed' : ''}.
              {mobileCount > 0 &&
                ` ${mobileCount} mobile ${mobileCount === 1 ? 'station has' : 'stations have'} no fixed place.`}
            </p>
          )}
        </div>
      )}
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
                          if (window.confirm(`Remove station ${station.number}, ${station.name}?`))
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
      )}
    </Panel>
  );
}
