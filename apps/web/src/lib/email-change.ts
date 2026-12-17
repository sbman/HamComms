import type { EmailChangeStatus } from '@hamcomms/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from './api.ts';

const KEY = ['email-change'] as const;

/** Changing your own sign-in email (FR-7.5): a pending change, asking, cancelling. */
export function useEmailChange() {
  const queryClient = useQueryClient();
  const set = (status: EmailChangeStatus) => queryClient.setQueryData(KEY, status);
  return {
    status: useQuery({
      queryKey: KEY,
      queryFn: ({ signal }) => api<EmailChangeStatus>('/api/v1/auth/email-change', { signal }),
    }),
    ask: useMutation({
      mutationFn: (values: { newEmail: string; password: string }) =>
        api<EmailChangeStatus>('/api/v1/auth/email-change', { method: 'POST', body: values }),
      onSuccess: set,
    }),
    cancel: useMutation({
      mutationFn: () => api<EmailChangeStatus>('/api/v1/auth/email-change', { method: 'DELETE' }),
      onSuccess: set,
    }),
  };
}
