import type { MfaSetup, MfaStatus, SecurityKeySummary } from '@hamcomms/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from './api.ts';

const KEY = ['mfa'] as const;

/** The browser can use security keys (WebAuthn) at all. */
export const securityKeysSupported = () =>
  typeof window !== 'undefined' && typeof window.PublicKeyCredential === 'function';

/**
 * The browser's security-key prompts. Loaded on demand, so the library stays
 * out of the first page load.
 */
const webauthn = () => import('@simplewebauthn/browser');

/** What went wrong with a security-key prompt, in words; null when the person cancelled. */
export function securityKeyProblem(error: unknown): string | null {
  const name = error instanceof Error ? error.name : '';
  if (name === 'NotAllowedError' || name === 'AbortError') return null;
  if (name === 'InvalidStateError') return 'That security key is already added.';
  if (name === 'SecurityError')
    return 'Security keys need the site’s own address (https). Ask whoever runs the server.';
  return 'The security key didn’t respond. Try again, or try another key.';
}

/** Your two-step sign-in (FR-2.9): status, authenticator app, security keys, recovery codes. */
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
      mutationFn: (password: string) =>
        api<MfaSetup>('/api/v1/auth/mfa/setup', { method: 'POST', body: { password } }),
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
    /** Asks the browser to register a key (it prompts for a touch), then saves it. */
    addKey: useMutation({
      mutationFn: async ({ name, password }: { name: string; password: string }) => {
        const { startRegistration } = await webauthn();
        const optionsJSON = await api<Parameters<typeof startRegistration>[0]['optionsJSON']>(
          '/api/v1/auth/mfa/security-keys/options',
          { method: 'POST', body: { password } },
        );
        const response = await startRegistration({ optionsJSON });
        return api<{ key: SecurityKeySummary; recoveryCodes: string[] }>(
          '/api/v1/auth/mfa/security-keys',
          { method: 'POST', body: { name, response } },
        );
      },
      onSuccess: refresh,
    }),
    removeKey: useMutation({
      mutationFn: ({ id, password }: { id: string; password: string }) =>
        api(`/api/v1/auth/mfa/security-keys/${id}`, { method: 'DELETE', body: { password } }),
      onSuccess: refresh,
    }),
  };
}

/** Second step of signing in with a security key: the browser prompts for a touch. */
export async function signInWithSecurityKey<T>(challenge: string): Promise<T> {
  const { startAuthentication } = await webauthn();
  const optionsJSON = await api<Parameters<typeof startAuthentication>[0]['optionsJSON']>(
    '/api/v1/auth/login/security-key/options',
    { method: 'POST', body: { challenge } },
  );
  const response = await startAuthentication({ optionsJSON });
  return api<T>('/api/v1/auth/login/security-key', {
    method: 'POST',
    body: { challenge, response },
  });
}
