import { useQuery } from '@tanstack/react-query';
import { api } from './api.ts';

export interface Policy {
  version: number;
  body: string;
  publishedAt: string;
}

/** The current terms of use or privacy policy (FR-21.1). */
export function usePolicy(kind: 'terms' | 'privacy') {
  return useQuery({
    queryKey: ['policy', kind],
    queryFn: ({ signal }) => api<Policy>(`/api/v1/${kind}`, { signal }),
  });
}
