import type { EventDetail } from '@hamcomms/shared';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { Button, FormMessage, Panel, Select, TextAreaField } from '../../components/ui/index.ts';
import { api, ApiError } from '../../lib/api.ts';
import { useTransferCandidates } from '../../lib/event-admin.ts';
import { useManagedGroups } from '../../lib/groups.ts';
import { useEventChange } from '../../lib/events.ts';
import { Section } from './event-parts.tsx';

const errorText = (error: unknown) =>
  error instanceof ApiError ? error.message : 'The change could not be saved.';

/** Notices at the top of an event: suspended (FR-4.17), or without an owner (FR-1.17). */
export function EventNotices({ event }: { event: EventDetail }) {
  return (
    <>
      {event.suspension && (
        <FormMessage tone="error">
          An Administrator suspended this event, so only its managers and the Administrators can see
          it. Reason: {event.suspension.reason}
        </FormMessage>
      )}
      {!event.owner && !event.archived && (
        <FormMessage tone="error">
          This event has no Event Administrator, so it is read-only until an Administrator transfers
          it to one.
        </FormMessage>
      )}
    </>
  );
}

/**
 * Handing the event to another Event Administrator, who must accept
 * (FR-4.16): its Event Administrator, or an Administrator.
 */
export function TransferSection({ event }: { event: EventDetail }) {
  const [open, setOpen] = useState(false);
  const [chosen, setChosen] = useState('');
  const [message, setMessage] = useState<{ tone: 'error' | 'success'; text: string } | null>(null);
  const candidates = useTransferCandidates(event.id, open && !event.transfer);
  const offer = useEventChange(event.id, (toUserId: string) =>
    api(`/api/v1/events/${event.id}/transfer`, { method: 'PUT', body: { toUserId } }),
  );
  const withdraw = useEventChange(event.id, () =>
    api(`/api/v1/events/${event.id}/transfer`, { method: 'DELETE' }),
  );

  return (
    <Section title="Transfer">
      {message && <FormMessage tone={message.tone}>{message.text}</FormMessage>}
      {event.transfer ? (
        <div className="flex flex-col gap-3">
          <p>
            Offered to {event.transfer.toName}. Nothing changes until they accept; we emailed them.
          </p>
          <div>
            <Button
              variant="secondary"
              disabled={withdraw.isPending}
              onClick={() => {
                setMessage(null);
                withdraw.mutate(undefined, {
                  onError: (e) => setMessage({ tone: 'error', text: errorText(e) }),
                });
              }}
            >
              Withdraw the offer
            </Button>
          </div>
        </div>
      ) : !open ? (
        <div className="flex flex-col items-start gap-2">
          <p className="text-sm text-text-soft">
            Hand this event to another Event Administrator. They run it once they accept.
          </p>
          <Button variant="secondary" onClick={() => setOpen(true)}>
            Transfer event
          </Button>
          {event.permissions.administer && <GroupHandover event={event} />}
        </div>
      ) : (
        <form
          aria-label="Transfer event"
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!chosen) return;
            setMessage(null);
            offer.mutate(chosen, {
              onSuccess: () => {
                setOpen(false);
                setChosen('');
              },
              onError: (err) => setMessage({ tone: 'error', text: errorText(err) }),
            });
          }}
        >
          <Select
            label="Offer it to"
            value={chosen}
            onChange={(e) => setChosen(e.target.value)}
            hint="Only Event Administrators can take over an event."
            options={[
              {
                value: '',
                label: candidates.isPending ? 'Loading…' : 'Choose an Event Administrator',
              },
              ...(candidates.data ?? []).map((c) => ({
                value: c.id,
                label: c.callsign ? `${c.callsign} – ${c.fullName}` : c.fullName,
              })),
            ]}
          />
          <div className="flex flex-wrap gap-3">
            <Button type="submit" disabled={!chosen || offer.isPending}>
              Send offer
            </Button>
            <Button variant="secondary" onClick={() => setOpen(false)}>
              Cancel
            </Button>
          </div>
        </form>
      )}
    </Section>
  );
}

/** FR-4.16, FR-17.10: hand the event to a group its Event Administrator manages, at once. */
function GroupHandover({ event }: { event: EventDetail }) {
  const managed = useManagedGroups();
  const [chosen, setChosen] = useState('');
  const hand = useEventChange(event.id, (groupId: string) =>
    api(`/api/v1/events/${event.id}/owner-group`, { method: 'PUT', body: { groupId } }),
  );
  const choices = managed.data.filter((g) => g.id !== event.ownerGroup?.id);
  if (choices.length === 0) return null;
  return (
    <form
      aria-label="Hand to a group"
      className="mt-2 flex w-full flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        const group = choices.find((g) => g.id === chosen);
        if (
          !group ||
          !window.confirm(
            `Hand ${event.name} to ${group.name}? All its Group Managers will run it.`,
          )
        )
          return;
        hand.mutate(chosen);
      }}
    >
      {hand.isError && <FormMessage tone="error">{errorText(hand.error)}</FormMessage>}
      <Select
        label="Or hand it to a group you manage"
        value={chosen}
        onChange={(e) => setChosen(e.target.value)}
        options={[
          { value: '', label: 'Choose a group' },
          ...choices.map((g) => ({ value: g.id, label: g.name })),
        ]}
      />
      <div>
        <Button type="submit" variant="secondary" disabled={!chosen || hand.isPending}>
          Hand to the group
        </Button>
      </div>
    </form>
  );
}

/** Suspending an event, or lifting the suspension: Administrators (FR-4.17). */
export function SuspensionSection({ event }: { event: EventDetail }) {
  const [reason, setReason] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const suspend = useEventChange(event.id, (text: string) =>
    api(`/api/v1/events/${event.id}/suspension`, { method: 'PUT', body: { reason: text } }),
  );
  const lift = useEventChange(event.id, () =>
    api(`/api/v1/events/${event.id}/suspension`, { method: 'DELETE' }),
  );

  return (
    <Section title="Suspension">
      {message && <FormMessage tone="error">{message}</FormMessage>}
      {event.suspended ? (
        <div className="flex flex-col items-start gap-2">
          <p className="text-sm text-text-soft">
            Lifting the suspension shows the event to operators again and emails its Event
            Administrator.
          </p>
          <Button
            variant="secondary"
            disabled={lift.isPending}
            onClick={() => {
              setMessage(null);
              lift.mutate(undefined, { onError: (e) => setMessage(errorText(e)) });
            }}
          >
            Lift the suspension
          </Button>
        </div>
      ) : (
        <form
          aria-label="Suspend event"
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (
              !window.confirm(
                `Suspend ${event.name}? Only its managers and the Administrators will see it.`,
              )
            )
              return;
            setMessage(null);
            suspend.mutate(reason, {
              onSuccess: () => setReason(''),
              onError: (err) => setMessage(errorText(err)),
            });
          }}
        >
          <TextAreaField
            label="Reason"
            hint="Emailed to the event’s Event Administrator."
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
          <div>
            <Button type="submit" variant="danger" disabled={!reason.trim() || suspend.isPending}>
              Suspend event
            </Button>
          </div>
        </form>
      )}
    </Section>
  );
}

/**
 * FR-4.21: an operator invited to the event can ask to work it, or decline.
 * Shown until they have a request.
 */
export function InvitationNotice({ event }: { event: EventDetail }) {
  const navigate = useNavigate();
  const decline = useEventChange(event.id, async () => {
    await api(`/api/v1/events/${event.id}/invitation/decline`, { method: 'POST' });
    // An Invite only event disappears once declined.
    if (event.visibility === 'invite') await navigate('/events');
  });
  if (!event.invited || event.myRequest) return null;
  return (
    <section aria-label="Your invitation">
      <Panel as="div">
        <p>
          You’re invited to help with communications at this event.
          {event.status === 'open'
            ? ' Ask to work it with Request to Work.'
            : ' You can ask to work it once it opens for requests.'}
        </p>
        {decline.isError && <FormMessage tone="error">{errorText(decline.error)}</FormMessage>}
        <div className="flex flex-wrap gap-3">
          {event.status === 'open' && (
            <Link
              to={`/events/${event.id}/request`}
              className="focus-ring inline-flex h-11 items-center rounded bg-accent px-5 font-display text-sm font-bold tracking-[0.1em] text-on-accent uppercase"
            >
              Ask to work it
            </Link>
          )}
          <Button
            variant="secondary"
            disabled={decline.isPending}
            onClick={() => {
              if (window.confirm(`Decline the invitation to ${event.name}?`))
                decline.mutate(undefined);
            }}
          >
            Decline
          </Button>
        </div>
      </Panel>
    </section>
  );
}
