import type { PlaceMatch } from '@hamcomms/shared';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { expectNoAxeViolations } from '../../test/axe.ts';
import type { LatLon, MapHandle, MapMarker } from './map-engine.ts';
import { MapPointPicker, PointsMap } from './maps.tsx';

/**
 * jsdom has no WebGL, so the engine is replaced by a stand-in that records
 * what the components ask of it and lets the test "click" the map (TR-13.14).
 */
const fake = vi.hoisted(() => ({
  markers: [] as MapMarker[],
  shown: [] as LatLon[],
  fitted: [] as LatLon[][],
  centre: { latitude: 40, longitude: -105 },
  pick: null as ((p: LatLon) => void) | null,
  label: '',
  fail: false,
}));

vi.mock('./map-engine.ts', () => ({
  createMap: (container: HTMLElement, options: { label: string }): MapHandle => {
    if (fake.fail) throw new Error('WebGL is not available');
    fake.label = options.label;
    const canvas = document.createElement('canvas');
    canvas.setAttribute('role', 'region');
    canvas.setAttribute('aria-label', options.label);
    container.append(canvas);
    return {
      setMarkers: (m) => {
        fake.markers = m;
      },
      center: () => fake.centre,
      show: (p) => fake.shown.push(p),
      fit: (p) => fake.fitted.push(p),
      onPick: (l) => {
        fake.pick = l;
      },
      setDark: () => {},
      destroy: () => canvas.remove(),
    };
  },
}));

const SOURCE = { tilesUrl: '/api/map-data/region.pmtiles', assetsUrl: '/api/map-data' };

const ADDRESS: PlaceMatch = {
  label: '1437 Bannock St, Denver',
  latitude: 39.7393,
  longitude: -104.9903,
  countryCode: 'US',
  regionName: 'Colorado',
  regionCode: 'US-CO',
  county: 'Denver County',
  locality: 'Denver',
  timeZone: 'America/Denver',
};

function Picker({
  findAddress,
  onUseAddress,
}: {
  findAddress?: (p: LatLon) => Promise<PlaceMatch | null>;
  onUseAddress?: (p: PlaceMatch) => void;
}) {
  const [point, setPoint] = useState<LatLon | null>(null);
  return (
    <MapPointPicker
      source={SOURCE}
      value={point}
      onChange={setPoint}
      label="Map for the station’s place"
      context={[{ id: 'a', kind: 'faint', label: '01', latitude: 39.5, longitude: -105.7 }]}
      findAddress={findAddress}
      onUseAddress={onUseAddress}
    />
  );
}

describe('maps (FR-4.25, FR-5.8, NFR-1.10)', () => {
  beforeEach(() => {
    fake.markers = [];
    fake.shown = [];
    fake.fitted = [];
    fake.pick = null;
    fake.fail = false;
  });

  it('NFR-1.10 shows nothing when maps are off', () => {
    const { container } = render(
      <>
        <MapPointPicker source={null} value={null} onChange={() => {}} label="Map" />
        <PointsMap source={null} label="Map" markers={[]} />
      </>,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it('FR-4.25 a point is chosen by clicking the map, or with the map’s centre from the keyboard', async () => {
    const user = userEvent.setup();
    const { container } = render(<Picker />);
    expect(
      await screen.findByRole('region', { name: 'Map for the station’s place' }),
    ).toBeVisible();
    expect(await screen.findByRole('status')).toHaveTextContent('No point yet');
    // The other stations are shown for reference, and the view fits them.
    await waitFor(() =>
      expect(fake.markers).toEqual([expect.objectContaining({ id: 'a', kind: 'faint' })]),
    );
    expect(fake.fitted).toHaveLength(1);

    fake.pick!({ latitude: 39.55, longitude: -105.78 });
    expect(await screen.findByText('Point on the map: 39.55000, -105.78000.')).toBeVisible();
    await waitFor(() =>
      expect(fake.markers).toContainEqual(
        expect.objectContaining({ kind: 'point', latitude: 39.55, longitude: -105.78 }),
      ),
    );
    // Picking on the map doesn't jump the view.
    expect(fake.shown).toEqual([]);

    await user.click(screen.getByRole('button', { name: 'Use the map’s centre' }));
    expect(screen.getByText('Point on the map: 40.00000, -105.00000.')).toBeVisible();
    await expectNoAxeViolations(container);
  });

  it('FR-4.25 finds the address at the point only when asked, and offers it', async () => {
    const user = userEvent.setup();
    const findAddress = vi.fn(async (_p: LatLon): Promise<PlaceMatch | null> => ADDRESS);
    const onUseAddress = vi.fn();
    render(<Picker findAddress={findAddress} onUseAddress={onUseAddress} />);
    expect(await screen.findByRole('button', { name: 'Find the address' })).toBeDisabled();
    await waitFor(() => expect(fake.pick).not.toBeNull());
    fake.pick!({ latitude: 39.7393, longitude: -104.9903 });
    expect(findAddress).not.toHaveBeenCalled();
    await user.click(await screen.findByRole('button', { name: 'Find the address' }));
    expect(findAddress).toHaveBeenCalledWith({ latitude: 39.7393, longitude: -104.9903 });
    expect(await screen.findByText('1437 Bannock St, Denver')).toBeVisible();
    expect(screen.getByText('© OpenStreetMap contributors')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Use this address' }));
    expect(onUseAddress).toHaveBeenCalledWith(ADDRESS);

    findAddress.mockResolvedValueOnce(null);
    await user.click(screen.getByRole('button', { name: 'Find the address' }));
    expect(await screen.findByText('No address was found at this point.')).toBeVisible();
  });

  it('NFR-1.10 says so when the map can’t be drawn, leaving the fields to do the job', async () => {
    fake.fail = true;
    render(<Picker />);
    expect(await screen.findByText(/The map can’t be shown on this device/)).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Use the map’s centre' })).not.toBeInTheDocument();
  });

  it('FR-5.8 shows places as markers and fits the view to them', async () => {
    const markers: MapMarker[] = [
      { id: '1', kind: 'net', label: '00', latitude: 39.55, longitude: -105.78 },
      { id: '2', kind: 'station', label: '01', latitude: 39.57, longitude: -105.74 },
    ];
    render(<PointsMap source={SOURCE} label="Map of the stations" markers={markers} />);
    expect(await screen.findByRole('region', { name: 'Map of the stations' })).toBeVisible();
    await waitFor(() => expect(fake.markers).toEqual(markers));
    expect(fake.fitted).toEqual([markers]);
  });
});
