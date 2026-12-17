import type { PreviewOptions, PreviewStart, SessionUser } from '@hamcomms/shared';
import { useMutation, useQuery } from '@tanstack/react-query';
import { api } from './api.ts';
import { useSetSignedInUser } from './auth.ts';

/** Events and data available for a role preview (FR-1.13). Administrators only. */
export function usePreviewOptions() {
  return useQuery({
    queryKey: ['preview-options'],
    queryFn: ({ signal }) => api<PreviewOptions>('/api/v1/preview/options', { signal }),
  });
}

/** Starts or switches a role preview; everything cached is refetched as the previewed role. */
export function useStartPreview() {
  const setUser = useSetSignedInUser();
  return useMutation({
    mutationFn: (body: PreviewStart) =>
      api<{ user: SessionUser }>('/api/v1/preview', { method: 'POST', body }),
    onSuccess: ({ user }) => setUser(user),
  });
}

/** Ends the role preview and returns to the Administrator's own view. */
export function useEndPreview() {
  const setUser = useSetSignedInUser();
  return useMutation({
    mutationFn: () => api<{ user: SessionUser }>('/api/v1/preview', { method: 'DELETE' }),
    onSuccess: ({ user }) => setUser(user),
  });
}
