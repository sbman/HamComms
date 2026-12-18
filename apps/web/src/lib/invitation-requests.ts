import type { InvitationRequestInput, InvitationRequestView, VouchRequest } from '@hamcomms/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from './api.ts';

const VOUCH_KEY = ['vouch-requests'] as const;
const REVIEW_KEY = ['invitation-requests'] as const;

/** FR-18.1: ask for an invitation. The answer is the same whatever happens next. */
export function useSubmitInvitationRequest() {
  return useMutation({
    mutationFn: (values: InvitationRequestInput) =>
      api('/api/v1/invitation-requests', { method: 'POST', body: values }),
  });
}

/** FR-18.2: confirm the address from the emailed link. */
export function useConfirmInvitationRequest() {
  return useMutation({
    mutationFn: (token: string) =>
      api('/api/v1/invitation-requests/confirm', { method: 'POST', body: { token } }),
  });
}

/** FR-18.6: requests that named the signed-in member to vouch for them. */
export function useVouchRequests(enabled = true) {
  return useQuery({
    queryKey: VOUCH_KEY,
    enabled,
    queryFn: async ({ signal }) =>
      (await api<{ requests: VouchRequest[] }>('/api/v1/vouch-requests', { signal })).requests,
  });
}

export function useAnswerVouch() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, vouch }: { id: string; vouch: boolean }) =>
      api(`/api/v1/vouch-requests/${id}`, { method: 'POST', body: { vouch } }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: VOUCH_KEY }),
  });
}

/** FR-18.7: the Administrators' review queue, or recent requests too. */
export function useInvitationRequests(all: boolean) {
  return useQuery({
    queryKey: [...REVIEW_KEY, all],
    queryFn: async ({ signal }) =>
      (
        await api<{ requests: InvitationRequestView[] }>(
          `/api/v1/admin/invitation-requests${all ? '?all=true' : ''}`,
          { signal },
        )
      ).requests,
  });
}

export function useDecideInvitationRequest() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      ...body
    }: { id: string } & ({ decision: 'approve' } | { decision: 'decline'; reason: string })) =>
      api(`/api/v1/admin/invitation-requests/${id}/decision`, { method: 'POST', body }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: REVIEW_KEY }),
  });
}
