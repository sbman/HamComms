import { EVENT_INVITATION_STATUS_LABELS, type EventDetail } from '@hamcomms/shared';
import { useId, useState } from 'react';
import { Link } from 'react-router';
import {
  Button,
  EmptyState,
  ErrorState,
  FormMessage,
  LoadingState,
} from '../../components/ui/index.ts';
import { api, ApiError } from '../../lib/api.ts';
import { useEventChange, useEventInvitations } from '../../lib/events.ts';
import { useCurrentEvent } from './event-context.ts';
import { Section } from './event-parts.tsx';
import { FindOperators } from './FindOperators.tsx';

const th = 'label-caps border-b border-line px-3 py-2.5 text-left font-semibold';
const td = 'border-b border-line-subtle px-3 py-3 align-middle';

/** The invite form: callsigns or email addresses, one per line (FR-4.20). */
function InviteForm({ event }: { event: EventDetail }) {
  const fieldId = useId();
  const [text, setText] = useState('');
  const [problems, setProblems] = useState<string[]>([]);
  const [message, setMessage] = useState<{ tone: 'error' | 'success'; text: string } | null>(null);
  const invite = useEventChange(event.id, (people: string[]) =>
    api<{ members: number; newPeople: number }>(`/api/v1/events/${event.id}/invitations`, {
      method: 'POST',
      body: { people },
    }),
  );

  return (
    <form
      aria-label="Invite operators"
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        const people = text
          .split(/[\n,]+/)
          .map((p) => p.trim())
          .filter(Boolean);
        if (people.length === 0) return;
        setMessage(null);
        setProblems([]);
        invite.mutate(people, {
          onSuccess: (result) => {
            const { members, newPeople } = result as { members: number; newPeople: number };
            setText('');
            const parts = [
              members ? `${members} ${members === 1 ? 'member' : 'members'}` : '',
              newPeople ? `${newPeople} new ${newPeople === 1 ? 'person' : 'people'}` : '',
            ].filter(Boolean);
            setMessage({
              tone: 'success',
              text: `Invited ${parts.join(' and ')}; we emailed them.`,
            });
          },
          onError: (err) => {
            if (err instanceof ApiError && err.fields) {
              setProblems(Object.values(err.fields));
              setMessage({ tone: 'error', text: `${err.message} Nobody was invited.` });
            } else
              setMessage({
                tone: 'error',
                text: err instanceof ApiError ? err.message : 'The invitations could not be sent.',
              });
          },
        });
      }}
    >
      {message && <FormMessage tone={message.tone}>{message.text}</FormMessage>}
      {problems.length > 0 && (
        <ul className="list-disc pl-5 text-sm text-alert">
          {problems.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      )}
      <div className="flex flex-col gap-1.5">
        <label htmlFor={fieldId} className="label-caps">
          Callsigns or email addresses
        </label>
        <textarea
          id={fieldId}
          rows={4}
          value={text}
          onChange={(e) => setText(e.target.value)}
          aria-describedby={`${fieldId}-hint`}
          className="focus-ring lcd w-full px-3 py-2"
        />
        <p id={`${fieldId}-hint`} className="text-sm text-text-soft">
          One per line. Members are invited by callsign or email; people who aren’t members yet, by
          email: they get an invitation to join HamComms that also invites them to this event.
        </p>
      </div>
      <div>
        <Button type="submit" disabled={invite.isPending || !text.trim()}>
          Send invitations
        </Button>
      </div>
    </form>
  );
}

/**
 * Invitations to work the event (FR-4.20, FR-4.21), for its managers: invite
 * members and new people, see who answered, withdraw unanswered ones.
 */
export function EventInvitationsPage() {
  const event = useCurrentEvent();
  const invitations = useEventInvitations(event.id);
  const [error, setError] = useState<string | null>(null);
  const withdraw = useEventChange(event.id, (invitationId: string) =>
    api(`/api/v1/events/${event.id}/invitations/${invitationId}`, { method: 'DELETE' }),
  );
  const writable = event.permissions.manage;

  return (
    <div className="flex max-w-4xl flex-col gap-10">
      <Section title="Invite operators">
        <p className="text-text-soft">
          {event.visibility === 'invite'
            ? 'This event is Invite only: only the operators you invite can see it and ask to work it.'
            : 'Invited operators are emailed and see the event marked Invited. Anyone can see this Public event anyway.'}{' '}
          Change who can see it under{' '}
          <Link to={`/events/${event.id}`} className="focus-ring text-accent-text underline">
            Overview › Edit details
          </Link>
          .
        </p>
        {writable && <InviteForm event={event} />}
      </Section>
      {event.permissions.administer && <FindOperators event={event} />}
      <Section title="Invited">
        {error && <FormMessage tone="error">{error}</FormMessage>}
        {invitations.isPending ? (
          <LoadingState />
        ) : invitations.isError ? (
          <ErrorState
            message="Couldn't load the invitations."
            onRetry={() => void invitations.refetch()}
          />
        ) : invitations.data.length === 0 ? (
          <EmptyState title="Nobody invited yet" />
        ) : (
          <div
            className="overflow-x-auto focus-ring"
            tabIndex={0}
            role="group"
            aria-label={`Invitations to work ${event.name}`}
          >
            <table className="w-full min-w-[560px] border-collapse">
              <caption className="sr-only">Invitations to work {event.name}</caption>
              <thead>
                <tr>
                  <th scope="col" className={th}>
                    Who
                  </th>
                  <th scope="col" className={th}>
                    Status
                  </th>
                  <th scope="col" className={th}>
                    Invited by
                  </th>
                  <th scope="col" className={th}>
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {invitations.data.map((inv) => (
                  <tr key={inv.id}>
                    <td className={td}>
                      {inv.person ? (
                        <>
                          {inv.person.callsign && (
                            <span className="font-readout text-accent-text">
                              {inv.person.callsign}{' '}
                            </span>
                          )}
                          {inv.person.fullName}
                        </>
                      ) : (
                        <>
                          {inv.email}
                          <span className="block text-sm text-text-soft">Not a member yet</span>
                        </>
                      )}
                    </td>
                    <td className={`${td} font-readout text-sm uppercase`}>
                      {EVENT_INVITATION_STATUS_LABELS[inv.status]}
                    </td>
                    <td className={td}>{inv.invitedBy ?? '—'}</td>
                    <td className={`${td} text-right`}>
                      {writable && inv.status === 'invited' && (
                        <button
                          type="button"
                          className="focus-ring h-11 rounded border border-alert px-3 font-display text-xs font-semibold tracking-[0.08em] text-alert uppercase"
                          disabled={withdraw.isPending}
                          onClick={() => {
                            setError(null);
                            withdraw.mutate(inv.id, {
                              onError: (e) =>
                                setError(e instanceof ApiError ? e.message : 'That didn’t work.'),
                            });
                          }}
                        >
                          Withdraw{' '}
                          <span className="sr-only">{inv.person?.fullName ?? inv.email ?? ''}</span>
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>
    </div>
  );
}
