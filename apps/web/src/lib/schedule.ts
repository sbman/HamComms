import type { RaceSchedule } from '@raceorg/shared';
import { useQuery } from '@tanstack/react-query';
import { api } from './api.ts';
import { raceKey } from './races.ts';

/** The race schedule, with contacts as the viewer may see them (FR-12). */
export function useSchedule(raceId: string) {
  return useQuery({
    queryKey: [...raceKey(raceId), 'schedule'],
    queryFn: ({ signal }) => api<RaceSchedule>(`/api/v1/races/${raceId}/schedule`, { signal }),
  });
}
