import { QueryClient, QueryClientProvider, QueryObserver } from '@tanstack/react-query';
import { renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import { testUser } from '../test/fake-api.ts';
import { SESSION_KEY, useSetSignedInUser } from './auth.ts';

describe('useSetSignedInUser', () => {
  it('a session check started before signing in cannot sign the user back out', async () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    let answer: ((value: null) => void) | undefined;
    // A page still watching the session, with a check in flight that will say "signed out".
    const observer = new QueryObserver(queryClient, {
      queryKey: SESSION_KEY,
      queryFn: ({ signal }) =>
        new Promise<null>((resolve) => {
          signal.addEventListener('abort', () => resolve(null));
          answer = resolve;
        }),
    });
    const unsubscribe = observer.subscribe(() => {});

    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
    const { result } = renderHook(() => useSetSignedInUser(), { wrapper });
    const user = testUser();
    result.current(user);
    answer?.(null);
    await new Promise((resolve) => setTimeout(resolve, 10));

    expect(queryClient.getQueryData(SESSION_KEY)).toEqual(user);
    unsubscribe();
  });
});
