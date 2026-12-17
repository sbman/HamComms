import type { EventSchedule } from '@hamcomms/shared';
import { useQuery } from '@tanstack/react-query';
import { api } from './api.ts';
import { eventKey } from './events.ts';

/** The event schedule, with contacts as the viewer may see them (FR-12). */
export function useSchedule(eventId: string) {
  return useQuery({
    queryKey: [...eventKey(eventId), 'schedule'],
    queryFn: ({ signal }) => api<EventSchedule>(`/api/v1/events/${eventId}/schedule`, { signal }),
  });
}
