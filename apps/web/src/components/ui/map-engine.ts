/**
 * The map engine (TR-13.12), loaded on demand by `MapPointPicker` and
 * `PointsMap` so pages without a map don't download it: MapLibre GL JS drawing
 * Protomaps vector tiles from one PMTiles file on this deployment's own
 * storage (TR-13.13, NFR-2.10). Nothing here talks to another site.
 */
import { layers, namedFlavor, type Flavor } from '@protomaps/basemaps';
import {
  addProtocol,
  LngLatBounds,
  Map as MapLibreMap,
  Marker,
  NavigationControl,
  setWorkerUrl,
  type MapMouseEvent,
  type StyleSpecification,
} from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
// Served from our own origin (the CSP's worker-src 'self'), not a blob.
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { Protocol } from 'pmtiles';
import { OSM_ATTRIBUTION } from '@hamcomms/shared';

export interface MapSource {
  tilesUrl: string;
  assetsUrl: string;
}

export interface LatLon {
  latitude: number;
  longitude: number;
}

export interface MapMarker extends LatLon {
  id: string;
  /** Short text on the marker, such as a station number. */
  label?: string;
  /** `point`: the place being chosen; `station`; `net`: Net Control; `faint`: context only. */
  kind: 'point' | 'station' | 'net' | 'faint';
  /** Read by screen readers as the marker's title. */
  title?: string;
}

export interface MapHandle {
  setMarkers(markers: MapMarker[]): void;
  /** The point at the map's centre (the centre mark). */
  center(): LatLon;
  /** Moves the view to a point, keeping the zoom unless one is given. */
  show(point: LatLon, zoom?: number): void;
  /** Fits the view to several points. */
  fit(points: LatLon[]): void;
  /** Called when the map is clicked or tapped, or the `point` marker dragged. */
  onPick(listener: (point: LatLon) => void): void;
  setDark(dark: boolean): void;
  destroy(): void;
}

let protocolAdded = false;

function setUp() {
  if (protocolAdded) return;
  setWorkerUrl(workerUrl);
  addProtocol('pmtiles', new Protocol().tile);
  protocolAdded = true;
}

const absolute = (url: string) => new URL(url, window.location.origin).href.replace(/\/$/, '');

/** A colour token's current value, for the map's own drawing. */
function token(name: string, fallback: string): string {
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return value || fallback;
}

/** Protomaps' light or dark flavour, with its ground taken from the app's own colours. */
function flavor(dark: boolean): Flavor {
  const base = namedFlavor(dark ? 'dark' : 'light');
  return {
    ...base,
    background: token('--ro-bg', base.background),
    earth: token('--ro-bg', base.earth),
  };
}

export function mapStyle(source: MapSource, dark: boolean): StyleSpecification {
  const assets = absolute(source.assetsUrl);
  return {
    version: 8,
    glyphs: `${assets}/fonts/{fontstack}/{range}.pbf`,
    sprite: `${assets}/sprites/v4/${dark ? 'dark' : 'light'}`,
    sources: {
      protomaps: {
        type: 'vector',
        url: `pmtiles://${absolute(source.tilesUrl)}`,
        attribution: OSM_ATTRIBUTION,
      },
    },
    layers: layers('protomaps', flavor(dark), { lang: 'en' }),
  };
}

function markerElement(marker: MapMarker): HTMLElement {
  const el = document.createElement('div');
  el.className = `map-marker map-marker-${marker.kind}`;
  if (marker.label) {
    const text = document.createElement('span');
    text.textContent = marker.label;
    el.append(text);
  }
  // The station list and the latitude/longitude fields carry the same
  // information for screen readers (NFR-1.10).
  el.setAttribute('aria-hidden', 'true');
  if (marker.title) el.title = marker.title;
  return el;
}

export function createMap(
  container: HTMLElement,
  options: { source: MapSource; dark: boolean; center: LatLon; zoom: number; label: string },
): MapHandle {
  setUp();
  let dark = options.dark;
  const map = new MapLibreMap({
    container,
    style: mapStyle(options.source, dark),
    center: [options.center.longitude, options.center.latitude],
    zoom: options.zoom,
    attributionControl: { compact: false },
    // Keep the page scrolling on phones; two fingers move the map.
    cooperativeGestures: false,
    dragRotate: false,
    pitchWithRotate: false,
    touchPitch: false,
  });
  map.touchZoomRotate.disableRotation();
  map.keyboard.disableRotation();
  map.addControl(new NavigationControl({ showCompass: false }), 'top-right');
  map.getCanvas().setAttribute('aria-label', options.label);

  let markers: Marker[] = [];
  const listeners: ((point: LatLon) => void)[] = [];
  const pick = (point: LatLon) => listeners.forEach((l) => l(point));

  map.on('click', (e: MapMouseEvent) => pick({ latitude: e.lngLat.lat, longitude: e.lngLat.lng }));

  return {
    setMarkers(next) {
      markers.forEach((m) => m.remove());
      markers = next.map((m) => {
        const marker = new Marker({
          element: markerElement(m),
          draggable: m.kind === 'point',
          anchor: m.kind === 'point' ? 'bottom' : 'center',
        })
          .setLngLat([m.longitude, m.latitude])
          .addTo(map);
        if (m.kind === 'point')
          marker.on('dragend', () => {
            const at = marker.getLngLat();
            pick({ latitude: at.lat, longitude: at.lng });
          });
        return marker;
      });
    },
    center() {
      const c = map.getCenter();
      return { latitude: c.lat, longitude: c.lng };
    },
    show(point, zoom) {
      map.jumpTo({ center: [point.longitude, point.latitude], ...(zoom ? { zoom } : {}) });
    },
    fit(points) {
      if (points.length === 0) return;
      if (points.length === 1) {
        map.jumpTo({ center: [points[0]!.longitude, points[0]!.latitude], zoom: 14 });
        return;
      }
      const bounds = new LngLatBounds();
      points.forEach((p) => bounds.extend([p.longitude, p.latitude]));
      map.fitBounds(bounds, { padding: 48, maxZoom: 15, duration: 0 });
    },
    onPick(listener) {
      listeners.push(listener);
    },
    setDark(next) {
      if (next === dark) return;
      dark = next;
      map.setStyle(mapStyle(options.source, dark));
    },
    destroy() {
      map.remove();
    },
  };
}
