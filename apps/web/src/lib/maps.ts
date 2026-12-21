import type { PlaceMatch } from '@hamcomms/shared';
import { useMutation } from '@tanstack/react-query';
import type { LatLon, MapSource } from '../components/ui/index.ts';
import { useBranding } from './admin.ts';
import { api } from './api.ts';

/** Where this deployment's maps come from, or null when maps are off (TR-13.13). */
export function useMapSource(): MapSource | null {
  return useBranding().data?.map ?? null;
}

/** The address at a point chosen on a map, when asked (FR-4.25, TR-2.14). */
export function usePlaceReverse() {
  return useMutation({
    mutationFn: async (point: LatLon) =>
      (
        await api<{ place: PlaceMatch | null }>('/api/v1/places/reverse', {
          method: 'POST',
          body: point,
        })
      ).place,
  });
}

/** The same while accepting an invitation, with its link (FR-3.7). */
export function useInvitationPlaceReverse(token: string) {
  return useMutation({
    mutationFn: async (point: LatLon) =>
      (
        await api<{ place: PlaceMatch | null }>('/api/v1/places/reverse-for-invitation', {
          method: 'POST',
          body: { ...point, token },
        })
      ).place,
  });
}

/** A string pair from a form as a point, when both are valid numbers. */
export function pointFrom(latitude: unknown, longitude: unknown): LatLon | null {
  const lat =
    typeof latitude === 'number' ? latitude : Number(String(latitude ?? '').trim() || NaN);
  const lon =
    typeof longitude === 'number' ? longitude : Number(String(longitude ?? '').trim() || NaN);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  if (Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  return { latitude: lat, longitude: lon };
}

/** Coordinates for a form field: about 1 m is plenty. */
export const coordinateText = (value: number) => value.toFixed(6).replace(/\.?0+$/, '');
