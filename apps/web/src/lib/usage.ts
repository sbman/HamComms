import type { UsageReport } from '@hamcomms/shared';
import { useQuery } from '@tanstack/react-query';
import { api } from './api.ts';

/** FR-16.5: how much of the hosting plans HamComms uses (Administrators). */
export function useUsage() {
  return useQuery({
    queryKey: ['admin', 'usage'],
    queryFn: ({ signal }) => api<UsageReport>('/api/v1/admin/usage', { signal }),
  });
}
