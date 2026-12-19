import type {
  EventDetail,
  EventInvitationSummary,
  EventTypeOption,
  PlaceMatch,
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

/** FR-19.6: the member's own events, past and upcoming. */
export function useMyEvents(enabled = true) {
  return useQuery({
    queryKey: [...EVENTS_KEY, 'mine'],
    enabled,
    queryFn: async ({ signal }) =>
      (await api<{ events: EventSummary[] }>('/api/v1/events?mine=true', { signal })).events,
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

/** Kinds of event (FR-4.13); Administrators can ask for retired ones too. */
export function useEventTypes(all = false) {
  return useQuery({
    queryKey: ['event-types', all],
    queryFn: async ({ signal }) =>
      (
        await api<{ types: EventTypeOption[] }>(`/api/v1/event-types${all ? '?all=true' : ''}`, {
          signal,
        })
      ).types,
    staleTime: 5 * 60_000,
  });
}

/** Looks a place up when the form asks (TR-2.14): never while typing. */
export function usePlaceLookup() {
  return useMutation({
    mutationFn: async (query: string) =>
      (
        await api<{ places: PlaceMatch[] }>('/api/v1/places/lookup', {
          method: 'POST',
          body: { query },
        })
      ).places,
  });
}

/** Who has been invited to work an event (FR-4.21); for its managers. */
export function useEventInvitations(eventId: string) {
  return useQuery({
    queryKey: [...eventKey(eventId), 'invitations'],
    queryFn: async ({ signal }) =>
      (
        await api<{ invitations: EventInvitationSummary[] }>(
          `/api/v1/events/${eventId}/invitations`,
          { signal },
        )
      ).invitations,
  });
}
