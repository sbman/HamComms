import type { UserSummary } from '@hamcomms/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { ErrorState, FormMessage, LoadingState, Panel } from '../../components/ui/index.ts';
import { useArchiveChange } from '../../lib/admin.ts';
import { api, ApiError } from '../../lib/api.ts';
import { useSession } from '../../lib/auth.ts';
import { useLiftEventAdminRevocation, useRevokeEventAdmin } from '../../lib/event-admin.ts';
import { PageHeader } from '../PageHeader.tsx';

const USERS_KEY = ['users'];

/** Every role held; Administrator and Event Administrator are independent (FR-1.2). */
const roleText = (u: UserSummary) => {
  if (u.kind === 'organizer') return 'Event Organizer';
  const roles = [
    ...(u.isAdmin ? ['Administrator'] : []),
    ...(u.isEventAdmin ? ['Event Administrator'] : []),
  ];
  return roles.length ? roles.join(', ') : 'Operator';
};

const th = 'label-caps border-b border-line px-3 py-2.5 text-left font-semibold';
const td = 'border-b border-line-subtle px-3 py-3 align-middle';
const action =
  'focus-ring h-11 rounded border px-3 font-display text-xs font-semibold tracking-[0.08em] uppercase';

/**
 * FR-1.3, FR-1.4, FR-1.17, FR-2.4: Administrators manage accounts and the
 * Administrator role, and can remove the Event Administrator role.
 */
export function UsersPage() {
  const { data: me } = useSession();
  const queryClient = useQueryClient();
  const [message, setMessage] = useState<string | null>(null);
  const users = useQuery({
    queryKey: USERS_KEY,
    queryFn: ({ signal }) => api<{ users: UserSummary[] }>('/api/v1/users', { signal }),
  });
  const update = useMutation({
    mutationFn: ({ id, ...body }: { id: string; active?: boolean; isAdmin?: boolean }) =>
      api(`/api/v1/users/${id}`, { method: 'PATCH', body }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: USERS_KEY }),
    onError: (error) =>
      setMessage(error instanceof ApiError ? error.message : 'The change could not be saved.'),
  });

  const archive = useArchiveChange();
  const revoke = useRevokeEventAdmin();
  const lift = useLiftEventAdminRevocation();
  const revokeEventAdmin = (user: UserSummary) => {
    // FR-1.17: the reason is emailed to them.
    const reason = window.prompt(
      `Why are you removing ${user.fullName}'s Event Administrator role? Your reason is emailed to them. Events they own become read-only until you transfer them.`,
    );
    if (reason === null) return;
    if (!reason.trim()) {
      setMessage('Give a reason; it is sent to them by email.');
      return;
    }
    setMessage(null);
    revoke.mutate(
      { userId: user.id, reason },
      {
        onError: (error) =>
          setMessage(error instanceof ApiError ? error.message : 'The change could not be saved.'),
      },
    );
  };
  const resetMfa = useMutation({
    mutationFn: (id: string) => api(`/api/v1/users/${id}/mfa-reset`, { method: 'POST' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: USERS_KEY }),
    onError: (error) =>
      setMessage(error instanceof ApiError ? error.message : 'The change could not be saved.'),
  });

  const change = (
    user: UserSummary,
    body: { active?: boolean; isAdmin?: boolean },
    question?: string,
  ) => {
    if (question && !window.confirm(question)) return;
    setMessage(null);
    update.mutate({ id: user.id, ...body });
  };

  return (
    <>
      <PageHeader title="Users">
        Everyone with an account. Deactivated accounts can't sign in. Archived accounts are in
        Administration › Archive. New people join by invitation. Members become Event Administrators
        themselves, from their Profile.
      </PageHeader>
      {message && (
        <div className="mb-4">
          <FormMessage tone="error">{message}</FormMessage>
        </div>
      )}
      {users.isPending ? (
        <LoadingState />
      ) : users.isError ? (
        <ErrorState message="Couldn't load the user list." onRetry={() => void users.refetch()} />
      ) : (
        <Panel as="div">
          <div
            className="overflow-x-auto focus-ring"
            tabIndex={0}
            role="group"
            aria-label="Accounts"
          >
            <table className="w-full min-w-[720px] border-collapse">
              <caption className="sr-only">Accounts</caption>
              <thead>
                <tr>
                  <th scope="col" className={th}>
                    Callsign
                  </th>
                  <th scope="col" className={th}>
                    Name
                  </th>
                  <th scope="col" className={th}>
                    Role
                  </th>
                  <th scope="col" className={th}>
                    Status
                  </th>
                  <th scope="col" className={th}>
                    Last sign-in
                  </th>
                  <th scope="col" className={th}>
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {users.data.users.map((u) => (
                  <tr key={u.id}>
                    <td className={`${td} font-readout text-accent-text`}>{u.callsign ?? '—'}</td>
                    <td className={td}>
                      <span className="block">{u.fullName}</span>
                      <span className="block text-sm text-text-soft">{u.email}</span>
                    </td>
                    <td className={td}>{roleText(u)}</td>
                    <td className={`${td} font-readout text-sm uppercase`}>
                      <span className={u.active ? 'text-ok' : 'text-alert'}>
                        {u.active ? 'Active' : 'Deactivated'}
                      </span>
                      {u.mfaEnabled && <span className="block text-text-soft">Two-step on</span>}
                    </td>
                    <td className={`${td} font-readout text-sm`}>
                      {u.lastLoginAt ? new Date(u.lastLoginAt).toLocaleDateString() : 'Never'}
                    </td>
                    <td className={`${td} whitespace-nowrap text-right`}>
                      <div className="flex justify-end gap-2">
                        {u.kind === 'operator' && (
                          <button
                            type="button"
                            className={`${action} border-accent-text text-accent-text`}
                            disabled={update.isPending}
                            onClick={() =>
                              change(
                                u,
                                { isAdmin: !u.isAdmin },
                                u.isAdmin
                                  ? `Remove the Administrator role from ${u.fullName}?`
                                  : undefined,
                              )
                            }
                          >
                            {u.isAdmin ? 'Remove admin' : 'Make admin'}{' '}
                            <span className="sr-only">({u.fullName})</span>
                          </button>
                        )}
                        {u.isEventAdmin && (
                          <button
                            type="button"
                            className={`${action} border-alert text-alert`}
                            disabled={revoke.isPending}
                            onClick={() => revokeEventAdmin(u)}
                          >
                            Remove Event Admin <span className="sr-only">({u.fullName})</span>
                          </button>
                        )}
                        {!u.isEventAdmin && u.eventAdminRevoked && (
                          <button
                            type="button"
                            className={action}
                            disabled={lift.isPending}
                            onClick={() => {
                              if (
                                window.confirm(
                                  `Let ${u.fullName} become an Event Administrator again? They still have to accept the agreement themselves.`,
                                )
                              )
                                lift.mutate(u.id, {
                                  onError: (error) =>
                                    setMessage(
                                      error instanceof ApiError
                                        ? error.message
                                        : 'The change could not be saved.',
                                    ),
                                });
                            }}
                          >
                            Allow Event Admin <span className="sr-only">({u.fullName})</span>
                          </button>
                        )}
                        <button
                          type="button"
                          className={`${action} ${u.active ? 'border-alert text-alert' : 'border-ok text-ok'}`}
                          disabled={update.isPending}
                          onClick={() =>
                            change(
                              u,
                              { active: !u.active },
                              u.active
                                ? `Deactivate ${u.fullName}? They'll be signed out and can't sign in until reactivated.${u.id === me?.id ? ' This is your own account.' : ''}`
                                : undefined,
                            )
                          }
                        >
                          {u.active ? 'Deactivate' : 'Reactivate'}{' '}
                          <span className="sr-only">({u.fullName})</span>
                        </button>
                        {u.mfaEnabled && u.id !== me?.id && (
                          <button
                            type="button"
                            className={`${action} border-line text-text`}
                            disabled={resetMfa.isPending}
                            onClick={() => {
                              // FR-2.9: for someone who lost their phone or key, and their recovery codes.
                              if (
                                !window.confirm(
                                  `Turn off two-step sign-in for ${u.fullName}? This removes their authenticator app, security keys and recovery codes. Do this only if you're sure it's them, for example after a lost phone or key. They can set it up again on their Profile.`,
                                )
                              )
                                return;
                              setMessage(null);
                              resetMfa.mutate(u.id);
                            }}
                          >
                            Reset two-step <span className="sr-only">({u.fullName})</span>
                          </button>
                        )}
                        {u.id !== me?.id && (
                          <button
                            type="button"
                            className={`${action} border-line text-text`}
                            disabled={archive.isPending}
                            onClick={() => {
                              // FR-15.5, FR-15.8: confirmed; history and reports are kept.
                              if (
                                !window.confirm(
                                  `Archive ${u.fullName}? They'll be signed out, can't sign in, and leave operator lists. Their history and reports are kept, and you can unarchive them from Administration › Archive.`,
                                )
                              )
                                return;
                              setMessage(null);
                              archive.mutate(
                                { type: 'users', ids: [u.id], archived: true },
                                {
                                  onError: (error) =>
                                    setMessage(
                                      error instanceof ApiError
                                        ? error.message
                                        : 'The account could not be archived.',
                                    ),
                                },
                              );
                            }}
                          >
                            Archive <span className="sr-only">({u.fullName})</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      )}
    </>
  );
}
