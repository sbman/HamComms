import type {
  MyRaceRequest,
  MyRequestSummary,
  raceRequestSchema,
  RequestWindow,
} from '@raceorg/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { z } from 'zod';
import { api } from './api.ts';
import { RACES_KEY, raceKey } from './races.ts';

export type RequestInput = z.output<typeof raceRequestSchema>;
export const MY_REQUESTS_KEY = ['requests', 'mine'] as const;
const myRequestKey = (raceId: string) => [...raceKey(raceId), 'my-request'] as const;

interface MyRequestResponse {
  request: MyRaceRequest | null;
  window: RequestWindow;
}

/** Your request for one race, and whether you can make or change it (FR-10). */
export function useMyRequest(raceId: string, enabled = true) {
  return useQuery({
    queryKey: myRequestKey(raceId),
    enabled,
    queryFn: ({ signal }) =>
      api<MyRequestResponse>(`/api/v1/races/${raceId}/my-request`, { signal }),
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

/** Save or withdraw your request; refreshes the race list and My Requests too. */
export function useRequestChange(raceId: string) {
  const queryClient = useQueryClient();
  const onSuccess = async (data: MyRequestResponse) => {
    queryClient.setQueryData(myRequestKey(raceId), data);
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: RACES_KEY }),
      queryClient.invalidateQueries({ queryKey: MY_REQUESTS_KEY }),
    ]);
  };
  return {
    save: useMutation({
      mutationFn: (input: RequestInput) =>
        api<MyRequestResponse>(`/api/v1/races/${raceId}/my-request`, {
          method: 'PUT',
          body: input,
        }),
      onSuccess,
    }),
    withdraw: useMutation({
      mutationFn: () =>
        api<MyRequestResponse>(`/api/v1/races/${raceId}/my-request`, { method: 'DELETE' }),
      onSuccess,
    }),
  };
}
