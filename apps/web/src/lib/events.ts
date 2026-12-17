import type {
  EventDetail,
  EventDocuments,
  EventFile,
  EventFrequency,
  EventSummary,
  Station,
} from '@hamcomms/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from './api.ts';

export const EVENTS_KEY = ['events'] as const;
export const eventKey = (id: string) => ['event', id] as const;

export function useEvents() {
  return useQuery({
    queryKey: EVENTS_KEY,
    queryFn: async ({ signal }) =>
      (await api<{ events: EventSummary[] }>('/api/v1/events', { signal })).events,
  });
}

export function useEvent(id: string) {
  return useQuery({
    queryKey: eventKey(id),
    queryFn: async ({ signal }) =>
      (await api<{ event: EventDetail }>(`/api/v1/events/${id}`, { signal })).event,
  });
}

export function useStations(eventId: string) {
  return useQuery({
    queryKey: [...eventKey(eventId), 'stations'],
    queryFn: async ({ signal }) =>
      (await api<{ stations: Station[] }>(`/api/v1/events/${eventId}/stations`, { signal }))
        .stations,
  });
}

/** The event's radio frequencies, primary first (FR-4.12). */
export function useFrequencies(eventId: string) {
  return useQuery({
    queryKey: [...eventKey(eventId), 'frequencies'],
    queryFn: async ({ signal }) =>
      (
        await api<{ frequencies: EventFrequency[] }>(`/api/v1/events/${eventId}/frequencies`, {
          signal,
        })
      ).frequencies,
  });
}

export function useEventDocuments(eventId: string) {
  return useQuery({
    queryKey: [...eventKey(eventId), 'documents'],
    queryFn: ({ signal }) => api<EventDocuments>(`/api/v1/events/${eventId}/documents`, { signal }),
  });
}

export function useEventFiles(eventId: string) {
  return useQuery({
    queryKey: [...eventKey(eventId), 'files'],
    queryFn: async ({ signal }) =>
      (await api<{ files: EventFile[] }>(`/api/v1/events/${eventId}/files`, { signal })).files,
  });
}

/**
 * A change to one event. Afterwards the event, its parts and the event list are
 * fetched again, since station counts and names show in several places.
 */
export function useEventChange<T>(eventId: string, change: (input: T) => Promise<unknown>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: change,
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: eventKey(eventId) }),
        queryClient.invalidateQueries({ queryKey: EVENTS_KEY }),
      ]);
    },
  });
}
