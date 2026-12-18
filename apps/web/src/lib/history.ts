import type { Attendance, HistoryEntry, historyEntrySchema } from '@hamcomms/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { z } from 'zod';
import { api } from './api.ts';
import { eventKey } from './events.ts';

export type HistoryEntryInput = z.input<typeof historyEntrySchema>;

/** Your events and stations worked (FR-14.2). */
export function useMyHistory() {
  return useQuery({
    queryKey: ['history', 'mine'],
    queryFn: async ({ signal }) =>
      (await api<{ entries: HistoryEntry[] }>('/api/v1/history/mine', { signal })).entries,
  });
}

/** FR-14.6: add or remove your own self-reported entries. */
export function useMyHistoryChange() {
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['history', 'mine'] });
  return {
    add: useMutation({
      mutationFn: (input: HistoryEntryInput) =>
        api('/api/v1/history/mine', { method: 'POST', body: input }),
      onSuccess: refresh,
    }),
    remove: useMutation({
      mutationFn: (entryId: string) => api(`/api/v1/history/mine/${entryId}`, { method: 'DELETE' }),
      onSuccess: refresh,
    }),
  };
}

/** Any operator's history, for Administrators (FR-14.3), and adding past events (FR-14.4). */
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

/** Mark who worked an event (FR-14.4). */
export function useAttendance(eventId: string) {
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries({ queryKey: eventKey(eventId) });
  return {
    mark: useMutation({
      mutationFn: ({
        assignmentId,
        attendance,
      }: {
        assignmentId: string;
        attendance: Attendance | null;
      }) =>
        api(`/api/v1/events/${eventId}/assignments/${assignmentId}/attendance`, {
          method: 'PUT',
          body: { attendance },
        }),
      onSuccess: refresh,
    }),
    allWorked: useMutation({
      mutationFn: () =>
        api<{ marked: number }>(`/api/v1/events/${eventId}/attendance/all-worked`, {
          method: 'POST',
        }),
      onSuccess: refresh,
    }),
  };
}
