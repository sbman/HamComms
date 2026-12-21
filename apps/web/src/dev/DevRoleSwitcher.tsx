import { primaryRoleLabel } from '@hamcomms/shared';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useRef } from 'react';
import { useNavigate } from 'react-router';
import { api, ApiError } from '../lib/api.ts';
import { useSession, useSetSignedInUser, useSignOut } from '../lib/auth.ts';
import type { SessionUser } from '@hamcomms/shared';

interface Persona {
  id: string;
  fullName: string;
  callsign: string | null;
  email: string;
  roleLabel: string;
}

/**
 * Development role switcher (TR-12.5): sign in as any seeded test user with one
 * click. Loaded only in development builds, and hidden unless the API has the
 * switcher enabled (DEV_ROLE_SWITCHER=true).
 */
export default function DevRoleSwitcher() {
  const panel = useRef<HTMLDetailsElement>(null);
  const navigate = useNavigate();
  const session = useSession();
  const setUser = useSetSignedInUser();
  const signOut = useSignOut();
  const personas = useQuery({
    queryKey: ['dev', 'personas'],
    queryFn: ({ signal }) => api<{ personas: Persona[] }>('/api/dev/personas', { signal }),
    retry: false,
  });
  const loginAs = (userId: string) =>
    api<{ user: SessionUser }>('/api/dev/login-as', { method: 'POST', body: { userId } });
  const switchTo = useMutation({
    // `pnpm db:seed` (also run by the browser tests) gives the test users new
    // ids, so a list loaded earlier can be stale: reload it and find them by email.
    mutationFn: async (persona: Persona) => {
      try {
        return await loginAs(persona.id);
      } catch (e) {
        if (!(e instanceof ApiError) || e.status !== 404) throw e;
        const fresh = (await personas.refetch()).data?.personas ?? [];
        const same = fresh.find((p) => p.email === persona.email);
        if (!same) throw e;
        return loginAs(same.id);
      }
    },
    onSuccess: ({ user }) => {
      setUser(user);
      if (panel.current) panel.current.open = false;
      void navigate('/home');
    },
  });

  if (!personas.data) return null;
  const current = session.data;

  return (
    <details
      ref={panel}
      className="relative"
      onToggle={(e) => {
        if (e.currentTarget.open) void personas.refetch();
      }}
    >
      <summary className="focus-ring flex h-11 cursor-pointer list-none items-center gap-2 rounded border border-dashed border-ok px-3 font-readout text-xs text-ok uppercase">
        <span aria-hidden="true">Dev</span>
        <span className="sr-only">Development role switcher. Signed in as</span>
        <span className="text-text">
          {current ? (current.callsign ?? current.fullName) : 'Signed out'}
        </span>
      </summary>
      <div className="absolute right-0 z-40 mt-2 w-72 rounded border border-line bg-panel p-3 shadow-lg">
        <p className="label-caps mb-2">Sign in as (dev only)</p>
        <ul className="flex flex-col gap-1">
          {personas.data.personas.map((p) => {
            const active = current?.id === p.id;
            return (
              <li key={p.id}>
                <button
                  type="button"
                  aria-current={active ? 'true' : undefined}
                  disabled={switchTo.isPending}
                  onClick={() => switchTo.mutate(p)}
                  className={`focus-ring flex w-full items-center justify-between gap-2 rounded px-2 py-2 text-left ${
                    active ? 'bg-lcd text-accent-text' : 'text-text hover:bg-lcd'
                  }`}
                >
                  <span>
                    <span className="block text-sm font-semibold">{p.fullName}</span>
                    <span className="block font-readout text-xs text-label">
                      {p.callsign ?? p.email}
                    </span>
                  </span>
                  <span className="font-readout text-xs uppercase">{p.roleLabel}</span>
                </button>
              </li>
            );
          })}
        </ul>
        {current && (
          <button
            type="button"
            onClick={() => signOut.mutate(undefined, { onSuccess: () => void navigate('/login') })}
            className="focus-ring mt-2 w-full rounded border border-line px-2 py-2 text-sm text-text"
          >
            Sign out ({primaryRoleLabel(current)})
          </button>
        )}
        {personas.data.personas.length === 0 && (
          <p className="text-sm text-text-soft">No seeded users. Run `pnpm db:seed`.</p>
        )}
      </div>
    </details>
  );
}
