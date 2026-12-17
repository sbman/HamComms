import type {
  MyEventRequest,
  MyRequestSummary,
  eventRequestSchema,
  RequestWindow,
} from '@hamcomms/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { z } from 'zod';
import { api } from './api.ts';
import { EVENTS_KEY, eventKey } from './events.ts';

export type RequestInput = z.output<typeof eventRequestSchema>;
export const MY_REQUESTS_KEY = ['requests', 'mine'] as const;
const myRequestKey = (eventId: string) => [...eventKey(eventId), 'my-request'] as const;

interface MyRequestResponse {
  request: MyEventRequest | null;
  window: RequestWindow;
}

/** Your request for one event, and whether you can make or change it (FR-10). */
export function useMyRequest(eventId: string, enabled = true) {
  return useQuery({
    queryKey: myRequestKey(eventId),
    enabled,
    queryFn: ({ signal }) =>
      api<MyRequestResponse>(`/api/v1/events/${eventId}/my-request`, { signal }),
  });
}

/** All your requests (FR-10.8). */
export function useMyRequests() {
  return useQuery({
    queryKey: MY_REQUESTS_KEY,
    queryFn: async ({ signal }) =>
      (await api<{ requests: MyRequestSummary[] }>('/api/v1/requests/mine', { signal })).requests,
  });
}

/** Save or withdraw your request; refreshes the event list and My Requests too. */
export function useRequestChange(eventId: string) {
  const queryClient = useQueryClient();
  const onSuccess = async (data: MyRequestResponse) => {
    queryClient.setQueryData(myRequestKey(eventId), data);
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: EVENTS_KEY }),
      queryClient.invalidateQueries({ queryKey: MY_REQUESTS_KEY }),
    ]);
  };
  return {
    save: useMutation({
      mutationFn: (input: RequestInput) =>
        api<MyRequestResponse>(`/api/v1/events/${eventId}/my-request`, {
          method: 'PUT',
          body: input,
        }),
      onSuccess,
    }),
    withdraw: useMutation({
      mutationFn: () =>
        api<MyRequestResponse>(`/api/v1/events/${eventId}/my-request`, { method: 'DELETE' }),
      onSuccess,
    }),
  };
}
