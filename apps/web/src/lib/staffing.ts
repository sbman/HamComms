import type {
  AssignmentCandidate,
  HelperCandidate,
  MyAssignment,
  EventTeam,
  eventMessageSchema,
  Staffing,
} from '@hamcomms/shared';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { z } from 'zod';
import { api, ApiError } from './api.ts';
import { EVENTS_KEY, eventKey } from './events.ts';
import { MY_REQUESTS_KEY } from './requests.ts';

export const MY_ASSIGNMENTS_KEY = ['assignments', 'mine'] as const;
const staffingKey = (eventId: string) => [...eventKey(eventId), 'staffing'] as const;

/** Stations with assignments and gear coverage, and requests for managers (FR-11.1–11.3). */
export function useStaffing(eventId: string) {
  return useQuery({
    queryKey: staffingKey(eventId),
    queryFn: ({ signal }) => api<Staffing>(`/api/v1/events/${eventId}/staffing`, { signal }),
  });
}

/**
 * Who could work a station for some hours (UTC ISO; by default its whole
 * window), best matches first, each with the hours they'd get (FR-11.4, FR-6.5).
 */
export function useCandidates(
  eventId: string,
  stationId: string | null,
  hours: { from: string; until: string } | null = null,
) {
  return useQuery({
    queryKey: [...staffingKey(eventId), 'candidates', stationId, hours?.from, hours?.until],
    enabled: stationId !== null,
    placeholderData: keepPreviousData,
    queryFn: async ({ signal }) => {
      const query = hours ? `?${new URLSearchParams(hours).toString()}` : '';
      // FR-11.10: helpers who aren't on HamComms come as their own list.
      return api<{ candidates: AssignmentCandidate[]; helpers: HelperCandidate[] }>(
        `/api/v1/events/${eventId}/stations/${stationId}/candidates${query}`,
        { signal },
      );
    },
  });
}

/** Hours for an assignment in event time; both null lets the server work them out. */
export interface ShiftInput {
  startsAt?: string | null;
  endsAt?: string | null;
}

export function useTeam(eventId: string, enabled = true) {
  return useQuery({
    queryKey: [...eventKey(eventId), 'team'],
    enabled,
    queryFn: ({ signal }) => api<EventTeam>(`/api/v1/events/${eventId}/team`, { signal }),
  });
}

/** Your assignments, soonest first (FR-11.5). */
export function useMyAssignments() {
  return useQuery({
    queryKey: MY_ASSIGNMENTS_KEY,
    queryFn: async ({ signal }) =>
      (await api<{ assignments: MyAssignment[] }>('/api/v1/assignments/mine', { signal }))
        .assignments,
  });
}

export type EventMessage = z.input<typeof eventMessageSchema>;

/** Assign, move, remove, decide and message; every change refreshes the event's staffing. */
export function useStaffingActions(eventId: string) {
  const queryClient = useQueryClient();
  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: eventKey(eventId) }),
      queryClient.invalidateQueries({ queryKey: EVENTS_KEY }),
      queryClient.invalidateQueries({ queryKey: MY_REQUESTS_KEY }),
      queryClient.invalidateQueries({ queryKey: MY_ASSIGNMENTS_KEY }),
    ]);
  const base = `/api/v1/events/${eventId}`;
  return {
    assign: useMutation({
      mutationFn: (
        input: {
          stationId: string;
          confirmWarnings?: boolean;
        } & ({ userId: string } | { helperId: string }) &
          ShiftInput,
      ) => api<{ id: string }>(`${base}/assignments`, { method: 'POST', body: input }),
      onSuccess: refresh,
    }),
    move: useMutation({
      mutationFn: ({
        id,
        ...input
      }: {
        id: string;
        stationId: string;
        confirmWarnings?: boolean;
      } & ShiftInput) => api(`${base}/assignments/${id}`, { method: 'PUT', body: input }),
      onSuccess: refresh,
    }),
    remove: useMutation({
      mutationFn: (id: string) => api(`${base}/assignments/${id}`, { method: 'DELETE' }),
      onSuccess: refresh,
    }),
    decide: useMutation({
      mutationFn: ({ id, status }: { id: string; status: 'not_assigned' | 'pending' }) =>
        api(`${base}/requests/${id}/decision`, { method: 'PUT', body: { status } }),
      onSuccess: refresh,
    }),
    message: useMutation({
      mutationFn: (input: EventMessage) =>
        api<{ sent: number }>(`${base}/messages`, { method: 'POST', body: input }),
    }),
  };
}

/**
 * Runs a staffing change; if the server lists warnings (FR-11.4), asks the
 * event manager to confirm and tries again with confirmWarnings.
 */
export async function withWarnings(run: (confirmWarnings: boolean) => Promise<unknown>) {
  try {
    await run(false);
    return true;
  } catch (error) {
    if (error instanceof ApiError && error.code === 'ASSIGNMENT_WARNINGS') {
      if (!window.confirm(`${error.message}\n\nAssign anyway?`)) return false;
      await run(true);
      return true;
    }
    throw error;
  }
}
