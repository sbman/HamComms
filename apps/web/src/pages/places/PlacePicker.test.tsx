import type { PlaceMatch } from '@hamcomms/shared';
import { QueryClient, QueryClientProvider, useMutation } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { LatLon, MapHandle } from '../../components/ui/map-engine.ts';
import { PlacePicker } from './PlacePicker.tsx';

const fake = vi.hoisted(() => ({ pick: null as ((p: LatLon) => void) | null }));
vi.mock('../../components/ui/map-engine.ts', () => ({
  createMap: (): MapHandle => ({
    setMarkers: () => {},
    center: () => ({ latitude: 0, longitude: 0 }),
    show: () => {},
    fit: () => {},
    onPick: (l) => {
      fake.pick = l;
    },
    setDark: () => {},
    destroy: () => {},
  }),
}));

const GOLDEN: PlaceMatch = {
  label: 'Golden, Colorado, United States',
  latitude: 39.7555,
  longitude: -105.2211,
  countryCode: 'US',
  regionName: 'Colorado',
  regionCode: 'US-CO',
  county: 'Jefferson County',
  locality: 'Golden',
  timeZone: 'America/Denver',
};

function Harness({
  onChoose,
  reverse,
}: {
  onChoose: (p: PlaceMatch) => void;
  reverse: (p: LatLon) => Promise<PlaceMatch | null>;
}) {
  const lookup = useMutation({ mutationFn: async (_query: string) => [GOLDEN] });
  const rev = useMutation({ mutationFn: reverse });
  return (
    <PlacePicker
      label="Town, or postal code with country"
      lookup={lookup}
      onChoose={onChoose}
      map={{ source: { tilesUrl: '/t.pmtiles', assetsUrl: '/a' }, reverse: rev }}
    />
  );
}

const renderPicker = (
  onChoose: (p: PlaceMatch) => void,
  reverse: (p: LatLon) => Promise<PlaceMatch | null>,
) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Harness onChoose={onChoose} reverse={reverse} />
    </QueryClientProvider>,
  );

describe('PlacePicker with a map (FR-4.25)', () => {
  it('a match is confirmed on the map before it is used', async () => {
    const user = userEvent.setup();
    const onChoose = vi.fn();
    const reverse = vi.fn(async (_p: LatLon): Promise<PlaceMatch | null> => null);
    renderPicker(onChoose, reverse);
    await user.type(screen.getByLabelText('Town, or postal code with country'), 'Golden');
    await user.click(screen.getByRole('button', { name: 'Look up' }));
    await user.click(await screen.findByRole('button', { name: GOLDEN.label }));
    expect(onChoose).not.toHaveBeenCalled();
    expect(screen.getByText(/Move the point if it isn’t quite right/)).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Use this place' }));
    expect(onChoose).toHaveBeenCalledWith(GOLDEN);
    expect(reverse).not.toHaveBeenCalled();
  });

  it('a point moved or chosen on the map is named by the address there, or its coordinates', async () => {
    const user = userEvent.setup();
    const onChoose = vi.fn();
    const reverse = vi.fn(async (p: LatLon): Promise<PlaceMatch | null> => ({
      ...GOLDEN,
      ...p,
      label: 'Near Golden',
    }));
    renderPicker(onChoose, reverse);
    expect(await screen.findByRole('button', { name: 'Use this place' })).toBeDisabled();
    await waitFor(() => expect(fake.pick).not.toBeNull());
    fake.pick!({ latitude: 39.76, longitude: -105.23 });
    await user.click(await screen.findByRole('button', { name: 'Use this place' }));
    await waitFor(() =>
      expect(onChoose).toHaveBeenCalledWith(
        expect.objectContaining({ label: 'Near Golden', latitude: 39.76, longitude: -105.23 }),
      ),
    );
    reverse.mockResolvedValueOnce(null);
    fake.pick!({ latitude: 10, longitude: 20 });
    await user.click(screen.getByRole('button', { name: 'Use this place' }));
    await waitFor(() =>
      expect(onChoose).toHaveBeenLastCalledWith(
        expect.objectContaining({ label: '10.0000, 20.0000', countryCode: null }),
      ),
    );
  });
});
