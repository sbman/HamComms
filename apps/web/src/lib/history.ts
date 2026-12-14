import type { Attendance, HistoryEntry, historyEntrySchema } from '@raceorg/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { z } from 'zod';
import { api } from './api.ts';
import { raceKey } from './races.ts';

export type HistoryEntryInput = z.input<typeof historyEntrySchema>;

/** Your races and stations worked (FR-14.2). */
export function useMyHistory() {
  return useQuery({
    queryKey: ['history', 'mine'],
    queryFn: async ({ signal }) =>
      (await api<{ entries: HistoryEntry[] }>('/api/v1/history/mine', { signal })).entries,
  });
}

/** Any operator's history, for Administrators (FR-14.3), and adding past races (FR-14.4). */
export function useOperatorHistory(userId: string) {
  const queryClient = useQueryClient();
  const key = ['history', userId];
  const refresh = () => queryClient.invalidateQueries({ queryKey: key });
  return {
    history: useQuery({
      queryKey: key,
      queryFn: async ({ signal }) =>
        (await api<{ entries: HistoryEntry[] }>(`/api/v1/operators/${userId}/history`, { signal }))
          .entries,
    }),
    add: useMutation({
      mutationFn: (input: HistoryEntryInput) =>
        api(`/api/v1/operators/${userId}/history`, { method: 'POST', body: input }),
      onSuccess: refresh,
    }),
    remove: useMutation({
      mutationFn: (entryId: string) =>
        api(`/api/v1/operators/${userId}/history/${entryId}`, { method: 'DELETE' }),
      onSuccess: refresh,
    }),
  };
}

/** Mark who worked a race (FR-14.4). */
export function useAttendance(raceId: string) {
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries({ queryKey: raceKey(raceId) });
  return {
    mark: useMutation({
      mutationFn: ({
        assignmentId,
        attendance,
      }: {
        assignmentId: string;
        attendance: Attendance | null;
      }) =>
        api(`/api/v1/races/${raceId}/assignments/${assignmentId}/attendance`, {
          method: 'PUT',
          body: { attendance },
        }),
      onSuccess: refresh,
    }),
    allWorked: useMutation({
      mutationFn: () =>
        api<{ marked: number }>(`/api/v1/races/${raceId}/attendance/all-worked`, {
          method: 'POST',
        }),
      onSuccess: refresh,
    }),
  };
}
