import {
  emailSchema,
  ROLE_LABELS,
  type InvitationRole,
  type InvitationStatus,
  type InvitationSummary,
  type EventSummary,
} from '@hamcomms/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useId, useState, type FormEvent } from 'react';
import {
  Button,
  ErrorState,
  FormMessage,
  LoadingState,
  Panel,
  Select,
} from '../../components/ui/index.ts';
import { api, ApiError } from '../../lib/api.ts';
import { useSession } from '../../lib/auth.ts';
import { useEvents } from '../../lib/events.ts';
import { PageHeader } from '../PageHeader.tsx';

const INVITATIONS_KEY = ['invitations'];

const STATUS_CLASSES: Record<InvitationStatus, string> = {
  pending: 'border border-accent-text text-accent-text',
  accepted: 'border border-ok text-ok',
  expired: 'border border-dashed border-label text-label',
  revoked: 'border border-alert text-alert',
};

const th = 'label-caps border-b border-line px-3 py-2.5 text-left font-semibold';
const td = 'border-b border-line-subtle px-3 py-3 align-middle';
const action =
  'focus-ring h-11 rounded border px-3 font-display text-xs font-semibold tracking-[0.08em] uppercase';

/** Splits pasted text into addresses: commas, semicolons, spaces or new lines. */
function parseEmails(text: string) {
  return text
    .split(/[\s,;]+/)
    .map((e) => e.trim())
    .filter(Boolean);
}

function InviteForm({
  isAdmin,
  isOperator,
  events,
}: {
  isAdmin: boolean;
  isOperator: boolean;
  events: EventSummary[];
}) {
  const queryClient = useQueryClient();
  const emailsId = useId();
  // FR-3.1, FR-3.10, FR-3.12: Administrators invite Operators and
  // Administrators; any Operator invites Operators; Event Organizers are
  // invited by the managers of the events they'll see.
  const roles: InvitationRole[] = [
    ...(isAdmin
      ? (['operator', 'administrator'] as const)
      : isOperator
        ? (['operator'] as const)
        : []),
    ...(events.length > 0 ? (['organizer'] as const) : []),
  ];
  const [role, setRole] = useState<InvitationRole>(roles[0]!);
  const [emailsText, setEmailsText] = useState('');
  const [eventIds, setEventIds] = useState<string[]>([]);
  const [errors, setErrors] = useState<string[]>([]);
  const [sent, setSent] = useState<string | null>(null);

  const create = useMutation({
    mutationFn: (body: { emails: string[]; role: InvitationRole; eventIds: string[] }) =>
      api<{ created: number }>('/api/v1/invitations', { method: 'POST', body }),
    onSuccess: ({ created }) => {
      setSent(`${created} invitation${created === 1 ? '' : 's'} sent.`);
      setEmailsText('');
      setEventIds([]);
      void queryClient.invalidateQueries({ queryKey: INVITATIONS_KEY });
    },
    onError: (error) => {
      if (error instanceof ApiError) {
        setErrors([error.message, ...Object.values(error.fields ?? {})]);
      } else {
        setErrors(['The invitations could not be sent.']);
      }
    },
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setSent(null);
    const emails = parseEmails(emailsText);
    const problems: string[] = [];
    if (emails.length === 0) problems.push('Enter at least one email address.');
    for (const e of emails)
      if (!emailSchema.safeParse(e).success) problems.push(`"${e}" isn't a valid email address.`);
    if (role === 'organizer' && eventIds.length === 0)
      problems.push('Choose at least one event for an Event Organizer.');
    setErrors(problems);
    if (problems.length === 0)
      create.mutate({ emails, role, eventIds: role === 'organizer' ? eventIds : [] });
  };

  return (
    <Panel heading="Invite people">
      <form noValidate onSubmit={submit} className="flex flex-col gap-5">
        {errors.length > 0 && (
          <div role="alert" className="rounded border border-alert px-4 py-3 text-alert">
            <ul className="list-disc pl-5">
              {errors.map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
          </div>
        )}
        {sent && <FormMessage tone="success">{sent}</FormMessage>}
        <div className="flex flex-col gap-2">
          <label htmlFor={emailsId} className="label-caps">
            Email addresses
          </label>
          <textarea
            id={emailsId}
            rows={3}
            value={emailsText}
            onChange={(e) => setEmailsText(e.target.value)}
            aria-describedby={`${emailsId}-hint`}
            className="focus-ring w-full rounded border border-b-2 border-line border-b-accent-fill bg-lcd px-3.5 py-2.5 text-base text-text"
          />
          <p id={`${emailsId}-hint`} className="text-sm text-text-soft">
            One or more, separated by commas or new lines. Everyone gets the same role.
          </p>
        </div>
        <Select
          label="Role"
          value={role}
          onChange={(e) => setRole(e.target.value as InvitationRole)}
          options={roles.map((r) => ({ value: r, label: ROLE_LABELS[r] }))}
        />
        {role === 'organizer' && (
          <fieldset className="flex flex-col gap-2">
            <legend className="label-caps mb-2">Events they can see</legend>
            {events.length === 0 && <p className="text-sm text-text-soft">No events available.</p>}
            {events.map((event) => (
              <label key={event.id} className="flex min-h-11 items-center gap-3">
                <input
                  type="checkbox"
                  className="size-5 accent-[var(--ro-accent-fill)]"
                  checked={eventIds.includes(event.id)}
                  onChange={(e) =>
                    setEventIds((ids) =>
                      e.target.checked ? [...ids, event.id] : ids.filter((id) => id !== event.id),
                    )
                  }
                />
                {event.name}
                <span className="font-readout text-sm text-label">{event.startDate}</span>
              </label>
            ))}
          </fieldset>
        )}
        <div>
          <Button type="submit" disabled={create.isPending}>
            {create.isPending ? 'Sending…' : 'Send invitations'}
          </Button>
        </div>
      </form>
    </Panel>
  );
}

/** FR-3.1, FR-3.6, FR-3.10: send and manage invitations. */
export function InvitationsPage() {
  const { data: me } = useSession();
  const queryClient = useQueryClient();
  const [message, setMessage] = useState<string | null>(null);
  const invitations = useQuery({
    queryKey: INVITATIONS_KEY,
    queryFn: ({ signal }) =>
      api<{ invitations: InvitationSummary[] }>('/api/v1/invitations', { signal }),
  });
  const events = useEvents();
  const manage = useMutation({
    mutationFn: ({ id, verb }: { id: string; verb: 'resend' | 'revoke' }) =>
      api(`/api/v1/invitations/${id}/${verb}`, { method: 'POST' }),
    onSuccess: (_, { verb }) => {
      setMessage(
        verb === 'resend' ? 'A new link has been sent; the old one no longer works.' : null,
      );
      void queryClient.invalidateQueries({ queryKey: INVITATIONS_KEY });
    },
    onError: (error) =>
      setMessage(error instanceof ApiError ? error.message : 'The change could not be saved.'),
  });

  if (!me) return null;
  const isAdmin = me.isAdmin;
  // Event Organizers only for events the inviter manages (FR-3.2).
  const invitableEvents = (events.data ?? []).filter(
    (r) => r.myRoles.includes('owner') || r.myRoles.includes('coordinator'),
  );

  return (
    <>
      <PageHeader title="Invitations">
        {isAdmin
          ? 'Invite people to join. Each person gets a link that works once.'
          : me.kind === 'operator'
            ? 'Invite operators you know and trust to volunteer responsibly: your invitation counts as vouching for them. You can invite a few people a week once your account is two weeks old. Event Organizers are invited for the events you manage.'
            : 'Invite Event Organizers for the events you manage.'}
      </PageHeader>
      <div className="flex flex-col gap-8">
        <div className="max-w-2xl">
          <InviteForm
            isAdmin={isAdmin}
            isOperator={me.kind === 'operator'}
            events={invitableEvents}
          />
        </div>

        <Panel heading={isAdmin ? 'All invitations' : 'Invitations you sent'}>
          {message && <FormMessage tone="success">{message}</FormMessage>}
          {invitations.isPending ? (
            <LoadingState />
          ) : invitations.isError ? (
            <ErrorState
              message="Couldn't load invitations."
              onRetry={() => void invitations.refetch()}
            />
          ) : invitations.data.invitations.length === 0 ? (
            <p className="text-text-soft">No invitations yet.</p>
          ) : (
            <div
              className="overflow-x-auto focus-ring"
              tabIndex={0}
              role="group"
              aria-label="Invitations"
            >
              <table className="w-full min-w-[720px] border-collapse">
                <caption className="sr-only">Invitations</caption>
                <thead>
                  <tr>
                    <th scope="col" className={th}>
                      Email
                    </th>
                    <th scope="col" className={th}>
                      Role
                    </th>
                    <th scope="col" className={th}>
                      Status
                    </th>
                    <th scope="col" className={th}>
                      Expires
                    </th>
                    <th scope="col" className={th}>
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {invitations.data.invitations.map((inv) => {
                    const open = inv.status === 'pending' || inv.status === 'expired';
                    return (
                      <tr key={inv.id}>
                        <td className={td}>
                          <span className="block">{inv.email}</span>
                          {inv.invitedBy && (
                            <span className="block text-sm text-text-soft">
                              Invited by {inv.invitedBy}
                            </span>
                          )}
                        </td>
                        <td className={td}>
                          {ROLE_LABELS[inv.role]}
                          {inv.events.length > 0 && (
                            <span className="block text-sm text-text-soft">
                              {inv.events.map((r) => r.name).join(', ')}
                            </span>
                          )}
                        </td>
                        <td className={td}>
                          <span
                            className={`inline-flex rounded-[2px] px-2 py-0.5 font-readout text-sm uppercase ${STATUS_CLASSES[inv.status]}`}
                          >
                            {inv.status}
                          </span>
                        </td>
                        <td className={`${td} font-readout text-sm`}>
                          {inv.status === 'accepted'
                            ? '—'
                            : new Date(inv.expiresAt).toLocaleDateString()}
                        </td>
                        <td className={`${td} whitespace-nowrap text-right`}>
                          {open && (
                            <div className="flex justify-end gap-2">
                              <button
                                type="button"
                                className={`${action} border-accent-text text-accent-text`}
                                disabled={manage.isPending}
                                onClick={() => manage.mutate({ id: inv.id, verb: 'resend' })}
                              >
                                Resend <span className="sr-only">to {inv.email}</span>
                              </button>
                              <button
                                type="button"
                                className={`${action} border-alert text-alert`}
                                disabled={manage.isPending}
                                onClick={() =>
                                  window.confirm(
                                    `Revoke the invitation to ${inv.email}? The link will stop working.`,
                                  ) && manage.mutate({ id: inv.id, verb: 'revoke' })
                                }
                              >
                                Revoke <span className="sr-only">invitation to {inv.email}</span>
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      </div>
    </>
  );
}
