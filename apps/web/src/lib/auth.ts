import type { SessionUser } from '@hamcomms/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { FieldValues, Path, UseFormSetError } from 'react-hook-form';
import { api, ApiError } from './api.ts';

export const SESSION_KEY = ['session'] as const;

/** The signed-in user, or null. Every page shares this one query. */
export function useSession() {
  return useQuery({
    queryKey: SESSION_KEY,
    queryFn: async ({ signal }) =>
      (await api<{ user: SessionUser | null }>('/api/v1/auth/session', { signal })).user,
    staleTime: 60_000,
  });
}

/** Stores a newly signed-in user and refetches everything for them. */
export function useSetSignedInUser() {
  const queryClient = useQueryClient();
  return (user: SessionUser | null) => {
    // Drop the previous user's data; keep the session and development-tool queries.
    queryClient.removeQueries({
      predicate: (q) => q.queryKey[0] !== SESSION_KEY[0] && q.queryKey[0] !== 'dev',
    });
    // A session check started before signing in (e.g. when the sign-in page
    // opened) may answer "signed out" after this; cancel it so it can't
    // overwrite the new user. Cancelling reverts synchronously.
    void queryClient.cancelQueries({ queryKey: SESSION_KEY });
    queryClient.setQueryData(SESSION_KEY, user);
  };
}

export function useSignOut() {
  const setUser = useSetSignedInUser();
  return useMutation({
    mutationFn: () => api('/api/v1/auth/logout', { method: 'POST' }),
    onSettled: () => setUser(null),
  });
}

/**
 * Shows the server's field-level errors on the matching form fields; returns
 * the overall message for anything else.
 */
export function applyServerErrors<T extends FieldValues>(
  error: unknown,
  setError: UseFormSetError<T>,
): string {
  if (!(error instanceof ApiError))
    return 'Something went wrong. Check your connection and try again.';
  for (const [field, message] of Object.entries(error.fields ?? {})) {
    setError(field as Path<T>, { type: 'server', message });
  }
  return error.message;
}

/** Where to go after signing in: only pages on this site, never another domain. */
export function safeNext(next: string | null): string {
  return next && next.startsWith('/') && !next.startsWith('//') ? next : '/home';
}
