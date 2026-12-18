import type {
  AgreementKind,
  AgreementVersion,
  EventAdminCandidate,
  EventAdminStatus,
  EventSummary,
  SessionUser,
  TransferOffer,
} from '@hamcomms/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from './api.ts';
import { SESSION_KEY } from './auth.ts';
import { eventKey, EVENTS_KEY } from './events.ts';

const STATUS_KEY = ['event-admin'] as const;
const OFFERS_KEY = ['transfer-offers'] as const;
const AGREEMENTS_KEY = ['agreements'] as const;

/** Your standing as an Event Administrator, with the agreement (FR-1.14, FR-1.15). */
export function useEventAdminStatus() {
  return useQuery({
    queryKey: STATUS_KEY,
    queryFn: ({ signal }) => api<EventAdminStatus>('/api/v1/event-admin', { signal }),
    // Two-step sign-in is set up on another page; always check afresh.
    staleTime: 0,
    refetchOnMount: 'always',
  });
}

/**
 * Upgrading, accepting a new agreement version, or giving up the role. The
 * session changes (roles, owned events), so it and the event lists are refreshed.
 */
function useRoleChange<T>(change: (input: T) => Promise<{ user: SessionUser | null }>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: change,
    onSuccess: async ({ user }) => {
      queryClient.setQueryData(SESSION_KEY, user);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: STATUS_KEY }),
        queryClient.invalidateQueries({ queryKey: EVENTS_KEY }),
        queryClient.invalidateQueries({ queryKey: ['event'] }),
      ]);
    },
  });
}

export const useAcceptEventAdmin = () =>
  useRoleChange((agreementVersion: number) =>
    api<{ user: SessionUser | null }>('/api/v1/event-admin', {
      method: 'POST',
      body: { agreementVersion, accept: true },
    }),
  );

export const useGiveUpEventAdmin = () =>
  useRoleChange(() =>
    api<{ user: SessionUser | null }>('/api/v1/event-admin', { method: 'DELETE' }),
  );

/** The archived events you may open: your own, or every one for Administrators (FR-15.4). */
export function useArchivedEvents(enabled: boolean) {
  return useQuery({
    queryKey: [...EVENTS_KEY, 'archived'],
    enabled,
    queryFn: async ({ signal }) =>
      (await api<{ events: EventSummary[] }>('/api/v1/events?archived=true', { signal })).events,
  });
}

/** Events other Event Administrators offered you (FR-4.16). */
export function useTransferOffers(enabled = true) {
  return useQuery({
    queryKey: OFFERS_KEY,
    enabled,
    queryFn: async ({ signal }) =>
      (await api<{ offers: TransferOffer[] }>('/api/v1/events/transfer-offers', { signal })).offers,
  });
}

/** Accepting or declining an offered event; accepting makes you its Event Administrator. */
export function useAnswerTransfer() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ eventId, accept }: { eventId: string; accept: boolean }) =>
      api(`/api/v1/events/${eventId}/transfer/${accept ? 'accept' : 'decline'}`, {
        method: 'POST',
      }),
    onSuccess: async (_data, { eventId }) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: OFFERS_KEY }),
        queryClient.invalidateQueries({ queryKey: SESSION_KEY }),
        queryClient.invalidateQueries({ queryKey: EVENTS_KEY }),
        queryClient.invalidateQueries({ queryKey: eventKey(eventId) }),
      ]);
    },
  });
}

/** Event Administrators an event can be offered to (FR-4.16). */
export function useTransferCandidates(eventId: string, enabled: boolean) {
  return useQuery({
    queryKey: [...eventKey(eventId), 'transfer-candidates'],
    enabled,
    queryFn: async ({ signal }) =>
      (
        await api<{ candidates: EventAdminCandidate[] }>(
          `/api/v1/events/${eventId}/transfer-candidates`,
          { signal },
        )
      ).candidates,
  });
}

/** Every version of the agreement or the terms of use, for Administrators (FR-1.19, FR-21.2). */
export function useAgreementVersions(kind: AgreementKind = 'event_admin') {
  return useQuery({
    queryKey: [...AGREEMENTS_KEY, kind],
    queryFn: async ({ signal }) =>
      (
        await api<{ versions: AgreementVersion[] }>(`/api/v1/admin/agreements?kind=${kind}`, {
          signal,
        })
      ).versions,
  });
}

export function usePublishAgreement(kind: AgreementKind = 'event_admin') {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: string) =>
      api<{ version: number }>('/api/v1/admin/agreements', {
        method: 'POST',
        body: { kind, body },
      }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: AGREEMENTS_KEY }),
        queryClient.invalidateQueries({ queryKey: STATUS_KEY }),
        queryClient.invalidateQueries({ queryKey: SESSION_KEY }),
      ]);
    },
  });
}

/** An Administrator removes someone's Event Administrator role, with a reason (FR-1.17). */
export function useRevokeEventAdmin() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ userId, reason }: { userId: string; reason: string }) =>
      api(`/api/v1/users/${userId}/revoke-event-admin`, { method: 'POST', body: { reason } }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['users'] }),
  });
}

/** An Administrator lets someone whose role they removed upgrade again (FR-1.17). */
export function useLiftEventAdminRevocation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (userId: string) =>
      api(`/api/v1/users/${userId}/revoke-event-admin`, { method: 'DELETE' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['users'] }),
  });
}
