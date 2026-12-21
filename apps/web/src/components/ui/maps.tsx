import { OSM_ATTRIBUTION, type PlaceMatch } from '@hamcomms/shared';
import { useEffect, useRef, useState } from 'react';
import { Button } from './Button.tsx';
import type { LatLon, MapHandle, MapMarker, MapSource } from './map-engine.ts';

export type { LatLon, MapMarker, MapSource } from './map-engine.ts';

/** Whole world, for a picker with nothing to start from. */
const WORLD = { center: { latitude: 25, longitude: 0 }, zoom: 1 };

/** True when the dark colours are showing (the theme's choice, or the system's). */
function isDark(): boolean {
  const chosen = document.documentElement.getAttribute('data-theme');
  if (chosen) return chosen === 'dark';
  return !window.matchMedia?.('(prefers-color-scheme: light)').matches;
}

/** Follows the theme as it changes, so the map's colours match the page's. */
function useDark(): boolean {
  const [dark, setDark] = useState(isDark);
  useEffect(() => {
    const update = () => setDark(isDark());
    const observer = new MutationObserver(update);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme'],
    });
    const media = window.matchMedia?.('(prefers-color-scheme: light)');
    media?.addEventListener('change', update);
    return () => {
      observer.disconnect();
      media?.removeEventListener('change', update);
    };
  }, []);
  return dark;
}

type Status = 'loading' | 'ready' | 'failed';

/**
 * Loads the engine and makes the map inside `container` once; the engine is a
 * separate download (TR-2.12). Without WebGL the map says so and the page's
 * text fields carry on (NFR-1.10).
 */
function useMap(
  container: React.RefObject<HTMLDivElement | null>,
  source: MapSource | null,
  label: string,
  initial: () => { center: LatLon; zoom: number },
) {
  const [map, setMap] = useState<MapHandle | null>(null);
  const [status, setStatus] = useState<Status>('loading');
  const dark = useDark();
  const darkRef = useRef(dark);
  useEffect(() => {
    darkRef.current = dark;
  }, [dark]);
  const initialRef = useRef(initial);
  const tilesUrl = source?.tilesUrl;
  const assetsUrl = source?.assetsUrl;

  useEffect(() => {
    if (!tilesUrl || !assetsUrl || !container.current) return;
    let handle: MapHandle | null = null;
    let cancelled = false;
    import('./map-engine.ts')
      .then(({ createMap }) => {
        if (cancelled || !container.current) return;
        handle = createMap(container.current, {
          source: { tilesUrl, assetsUrl },
          dark: darkRef.current,
          label,
          ...initialRef.current(),
        });
        setMap(handle);
        setStatus('ready');
      })
      .catch(() => {
        if (!cancelled) setStatus('failed');
      });
    return () => {
      cancelled = true;
      handle?.destroy();
      setMap(null);
    };
  }, [tilesUrl, assetsUrl, label, container]);

  useEffect(() => map?.setDark(dark), [map, dark]);
  return { map, status };
}

function MapFrame({
  container,
  status,
  centreMark,
  height = 'h-72',
}: {
  container: React.RefObject<HTMLDivElement | null>;
  status: Status;
  centreMark?: boolean;
  height?: string;
}) {
  return (
    <div className={`relative ${height} overflow-hidden rounded-md border border-line bg-screen`}>
      {/* MapLibre's stylesheet makes this `position: relative`, so size it, don't place it. */}
      <div ref={container} className="h-full w-full" />
      {centreMark && status === 'ready' && <span aria-hidden="true" className="map-centre-mark" />}
      {status === 'loading' && (
        <p className="absolute inset-0 grid place-items-center text-sm text-text-soft">
          Loading map…
        </p>
      )}
      {status === 'failed' && (
        <p className="absolute inset-0 grid place-items-center p-4 text-center text-sm text-text-soft">
          The map can’t be shown on this device. The place can still be entered as text.
        </p>
      )}
    </div>
  );
}

const formatPoint = (p: LatLon) => `${p.latitude.toFixed(5)}, ${p.longitude.toFixed(5)}`;

/**
 * Chooses a point on a map (FR-4.25): click or tap, drag the marker, or move
 * the map and use its centre (the keyboard way, NFR-1.10). Optionally finds
 * the address at the point, when asked (TR-2.14), for the page to use.
 * Renders nothing when maps are off.
 */
export function MapPointPicker({
  source,
  value,
  onChange,
  label,
  hint,
  context = [],
  start,
  findAddress,
  onUseAddress,
}: {
  source: MapSource | null;
  value: LatLon | null;
  onChange: (point: LatLon) => void;
  /** The map's accessible name, e.g. "Map for the station's place". */
  label: string;
  hint?: string;
  /** Other places shown faintly for reference, such as the event's other stations. */
  context?: MapMarker[];
  /** Where to start when there is no point yet. */
  start?: LatLon | null;
  findAddress?: (point: LatLon) => Promise<PlaceMatch | null>;
  onUseAddress?: (place: PlaceMatch) => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const contextRef = useRef(context);
  useEffect(() => {
    contextRef.current = context;
  });
  const { map, status } = useMap(container, source, label, () => {
    if (value) return { center: value, zoom: 15 };
    if (start) return { center: start, zoom: 12 };
    return WORLD;
  });
  const onChangeRef = useRef(onChange);
  useEffect(() => {
    onChangeRef.current = onChange;
  });
  /** The last point chosen on the map, so typing elsewhere re-centres but picking doesn't. */
  const picked = useRef<LatLon | null>(null);
  const [address, setAddress] = useState<
    | { state: 'idle' }
    | { state: 'finding' }
    | { state: 'found'; place: PlaceMatch | null }
    | { state: 'error'; message: string }
  >({ state: 'idle' });

  useEffect(() => {
    if (!map) return;
    map.onPick((point) => {
      picked.current = point;
      setAddress({ state: 'idle' });
      onChangeRef.current(point);
    });
    if (!value && contextRef.current.length > 0) map.fit(contextRef.current);
    // Only when the map is made.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map]);

  const lat = value?.latitude;
  const lon = value?.longitude;
  useEffect(() => {
    if (!map) return;
    const markers: MapMarker[] = [...contextRef.current];
    if (lat !== undefined && lon !== undefined) {
      markers.push({ id: 'point', kind: 'point', latitude: lat, longitude: lon });
      const fromMap = picked.current?.latitude === lat && picked.current?.longitude === lon;
      if (!fromMap) map.show({ latitude: lat, longitude: lon });
    }
    map.setMarkers(markers);
  }, [map, lat, lon, context.length]);

  if (!source) return null;

  const find = async () => {
    if (!value || !findAddress) return;
    setAddress({ state: 'finding' });
    try {
      setAddress({ state: 'found', place: await findAddress(value) });
    } catch (e) {
      setAddress({
        state: 'error',
        message: e instanceof Error ? e.message : 'Finding the address didn’t work.',
      });
    }
  };

  return (
    <div className="flex flex-col gap-3">
      {hint && <p className="text-sm text-text-soft">{hint}</p>}
      <MapFrame container={container} status={status} centreMark />
      {status === 'ready' && (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <Button
              variant="secondary"
              onClick={() => {
                const point = map!.center();
                picked.current = point;
                setAddress({ state: 'idle' });
                onChange(point);
              }}
            >
              Use the map’s centre
            </Button>
            {findAddress && onUseAddress && (
              <Button
                variant="secondary"
                disabled={!value || address.state === 'finding'}
                onClick={() => void find()}
              >
                {address.state === 'finding' ? 'Finding…' : 'Find the address'}
              </Button>
            )}
          </div>
          <p role="status" className="text-sm text-text-soft">
            {value
              ? `Point on the map: ${formatPoint(value)}.`
              : 'No point yet: click or tap the map, or move it and use its centre.'}
          </p>
        </>
      )}
      {address.state === 'error' && (
        <p role="status" className="text-sm text-text-soft">
          {address.message}
        </p>
      )}
      {address.state === 'found' && (
        <div className="flex flex-col gap-2">
          {address.place ? (
            <>
              <p className="text-sm">
                <span className="label-caps mr-2">Address</span>
                {address.place.label}
              </p>
              <div>
                <Button
                  variant="secondary"
                  onClick={() => {
                    onUseAddress?.(address.place!);
                    setAddress({ state: 'idle' });
                  }}
                >
                  Use this address
                </Button>
              </div>
              <p className="text-xs text-text-soft">{OSM_ATTRIBUTION}</p>
            </>
          ) : (
            <p role="status" className="text-sm text-text-soft">
              No address was found at this point.
            </p>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * Places shown on a map (FR-5.8), such as an event's stations. It adds to a
 * list on the same page, never replaces it (NFR-1.10). Renders nothing when
 * maps are off or there is nothing to show.
 */
export function PointsMap({
  source,
  markers,
  label,
  height,
}: {
  source: MapSource | null;
  markers: MapMarker[];
  label: string;
  height?: string;
}) {
  const container = useRef<HTMLDivElement>(null);
  const first = markers[0];
  const { map, status } = useMap(container, markers.length > 0 ? source : null, label, () => ({
    center: first ?? WORLD.center,
    zoom: first ? 13 : WORLD.zoom,
  }));
  const key = markers.map((m) => `${m.id}:${m.latitude}:${m.longitude}:${m.kind}`).join('|');
  const markersRef = useRef(markers);
  useEffect(() => {
    markersRef.current = markers;
  });
  useEffect(() => {
    if (!map) return;
    map.setMarkers(markersRef.current);
    map.fit(markersRef.current);
  }, [map, key]);

  if (!source || markers.length === 0) return null;
  return <MapFrame container={container} status={status} height={height} />;
}
