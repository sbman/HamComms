import { OSM_ATTRIBUTION, type PlaceMatch } from '@hamcomms/shared';
import type { UseMutationResult } from '@tanstack/react-query';
import { useId, useState } from 'react';
import {
  Button,
  DisplayField,
  MapPointPicker,
  type LatLon,
  type MapSource,
} from '../../components/ui/index.ts';
import { ApiError } from '../../lib/api.ts';

/** A point with no address found: its coordinates stand in for the name. */
function pointOnly(point: LatLon): PlaceMatch {
  return {
    label: `${point.latitude.toFixed(4)}, ${point.longitude.toFixed(4)}`,
    latitude: point.latitude,
    longitude: point.longitude,
    countryCode: null,
    regionName: null,
    regionCode: null,
    county: null,
    locality: null,
    timeZone: null,
  };
}

/**
 * Text, looked up when asked (never while typing, TR-2.14), then chosen from
 * the matches. Shows OpenStreetMap's attribution with the results (TR-13.6).
 *
 * With `map` (FR-4.25), a chosen match is shown on a map to confirm, and the
 * point can be moved, or chosen on the map without looking anything up; the
 * address at a moved point is found when the place is used.
 */
export function PlacePicker({
  label,
  hint,
  buttonLabel = 'Look up',
  lookup,
  onChoose,
  map,
}: {
  label: string;
  hint?: string;
  buttonLabel?: string;
  lookup: UseMutationResult<PlaceMatch[], Error, string>;
  onChoose: (place: PlaceMatch) => void;
  map?: {
    source: MapSource | null;
    reverse: UseMutationResult<PlaceMatch | null, Error, LatLon>;
    /** E.g. that a home location is stored only roughly. */
    hint?: string;
  };
}) {
  const [text, setText] = useState('');
  const [matches, setMatches] = useState<PlaceMatch[] | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const listId = useId();
  const withMap = Boolean(map?.source);
  /** The match being confirmed on the map, and the point there (moved or not). */
  const [pending, setPending] = useState<PlaceMatch | null>(null);
  const [point, setPoint] = useState<LatLon | null>(null);

  const use = () => {
    if (!point || !map) return;
    if (pending && pending.latitude === point.latitude && pending.longitude === point.longitude) {
      onChoose(pending);
      return;
    }
    setNote(null);
    map.reverse.mutate(point, {
      onSuccess: (place) => onChoose(place ?? pointOnly(point)),
      // The point is what matters; the address is only its name.
      onError: () => onChoose(pointOnly(point)),
    });
  };

  const find = () => {
    setNote(null);
    setMatches(null);
    if (text.trim().length < 3) {
      setNote('Enter at least 3 characters: a town, or a postal code with its country.');
      return;
    }
    lookup.mutate(text.trim(), {
      onSuccess: (places) => {
        setMatches(places);
        if (places.length === 0) setNote('Nothing matched. Try other words.');
      },
      onError: (e) => setNote(e instanceof ApiError ? e.message : 'The lookup didn’t work.'),
    });
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-48 flex-1">
          <DisplayField
            label={label}
            hint={hint}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                find();
              }
            }}
          />
        </div>
        <Button variant="secondary" disabled={lookup.isPending} onClick={find}>
          {lookup.isPending ? 'Looking up…' : buttonLabel}
        </Button>
      </div>
      {note && (
        <p role="status" className="text-sm text-text-soft">
          {note}
        </p>
      )}
      {matches && matches.length > 0 && (
        <div className="flex flex-col gap-2">
          <ul id={listId} aria-label="Places found" className="flex flex-col gap-2">
            {matches.map((place, i) => (
              <li key={i}>
                <button
                  type="button"
                  className="focus-ring key-face w-full px-4 py-3 text-left"
                  onClick={() => {
                    setMatches(null);
                    setText('');
                    if (withMap) {
                      setPending(place);
                      setPoint({ latitude: place.latitude, longitude: place.longitude });
                    } else onChoose(place);
                  }}
                >
                  {place.label}
                </button>
              </li>
            ))}
          </ul>
          <p className="text-xs text-text-soft">{OSM_ATTRIBUTION}</p>
        </div>
      )}
      {map && withMap && (
        <>
          <MapPointPicker
            source={map.source}
            value={point}
            onChange={setPoint}
            label={`Map: ${label}`}
            hint={
              pending
                ? `${pending.label}. Move the point if it isn’t quite right, then use it.`
                : (map.hint ?? 'Or choose the place on the map.')
            }
          />
          <div>
            <Button disabled={!point || map.reverse.isPending} onClick={use}>
              {map.reverse.isPending ? 'Finding the address…' : 'Use this place'}
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
