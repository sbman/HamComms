import type { MfaSetup, MfaStatus } from '@raceorg/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from './api.ts';

const KEY = ['mfa'] as const;

/** Your two-step sign-in (FR-2.9): status, setup, and turning it off. */
export function useMfa() {
  const queryClient = useQueryClient();
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: KEY });
    // Turning it on may restore Administrator rights (FR-2.9), so reload the session too.
    void queryClient.invalidateQueries({ queryKey: ['session'] });
  };
  return {
    status: useQuery({
      queryKey: KEY,
      queryFn: ({ signal }) => api<MfaStatus>('/api/v1/auth/mfa', { signal }),
    }),
    setup: useMutation({
      mutationFn: () => api<MfaSetup>('/api/v1/auth/mfa/setup', { method: 'POST' }),
    }),
    enable: useMutation({
      mutationFn: (code: string) =>
        api<{ recoveryCodes: string[] }>('/api/v1/auth/mfa/enable', {
          method: 'POST',
          body: { code },
        }),
      onSuccess: refresh,
    }),
    disable: useMutation({
      mutationFn: (password: string) =>
        api('/api/v1/auth/mfa/disable', { method: 'POST', body: { password } }),
      onSuccess: refresh,
    }),
    newCodes: useMutation({
      mutationFn: (password: string) =>
        api<{ recoveryCodes: string[] }>('/api/v1/auth/mfa/recovery-codes', {
          method: 'POST',
          body: { password },
        }),
      onSuccess: refresh,
    }),
  };
}
