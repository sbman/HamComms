import type { HomeData } from '@hamcomms/shared';
import { useQuery } from '@tanstack/react-query';
import { api } from './api.ts';

/** FR-22: invitations received and sent, events managed and groups, for Home. */
export function useHome() {
  return useQuery({
    queryKey: ['home'],
    queryFn: ({ signal }) => api<HomeData>('/api/v1/home', { signal }),
  });
}
