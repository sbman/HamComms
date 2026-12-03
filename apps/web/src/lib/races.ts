import type {
  RaceDetail,
  RaceDocuments,
  RaceFile,
  RaceFrequency,
  RaceSummary,
  Station,
} from '@raceorg/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from './api.ts';

export const RACES_KEY = ['races'] as const;
export const raceKey = (id: string) => ['race', id] as const;

export function useRaces() {
  return useQuery({
    queryKey: RACES_KEY,
    queryFn: async ({ signal }) =>
      (await api<{ races: RaceSummary[] }>('/api/v1/races', { signal })).races,
  });
}

export function useRace(id: string) {
  return useQuery({
    queryKey: raceKey(id),
    queryFn: async ({ signal }) =>
      (await api<{ race: RaceDetail }>(`/api/v1/races/${id}`, { signal })).race,
  });
}

export function useStations(raceId: string) {
  return useQuery({
    queryKey: [...raceKey(raceId), 'stations'],
    queryFn: async ({ signal }) =>
      (await api<{ stations: Station[] }>(`/api/v1/races/${raceId}/stations`, { signal })).stations,
  });
}

/** The race's radio frequencies, primary first (FR-4.12). */
export function useFrequencies(raceId: string) {
  return useQuery({
    queryKey: [...raceKey(raceId), 'frequencies'],
    queryFn: async ({ signal }) =>
      (
        await api<{ frequencies: RaceFrequency[] }>(`/api/v1/races/${raceId}/frequencies`, {
          signal,
        })
      ).frequencies,
  });
}

export function useRaceDocuments(raceId: string) {
  return useQuery({
    queryKey: [...raceKey(raceId), 'documents'],
    queryFn: ({ signal }) => api<RaceDocuments>(`/api/v1/races/${raceId}/documents`, { signal }),
  });
}

export function useRaceFiles(raceId: string) {
  return useQuery({
    queryKey: [...raceKey(raceId), 'files'],
    queryFn: async ({ signal }) =>
      (await api<{ files: RaceFile[] }>(`/api/v1/races/${raceId}/files`, { signal })).files,
  });
}

/**
 * A change to one race. Afterwards the race, its parts and the race list are
 * fetched again, since station counts and names show in several places.
 */
export function useRaceChange<T>(raceId: string, change: (input: T) => Promise<unknown>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: change,
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: raceKey(raceId) }),
        queryClient.invalidateQueries({ queryKey: RACES_KEY }),
      ]);
    },
  });
}
