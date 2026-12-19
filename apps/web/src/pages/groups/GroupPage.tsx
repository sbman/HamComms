import { GROUP_JOIN_POLICY_LABELS, regionLabel, type GroupDetail } from '@hamcomms/shared';
import { useId, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import {
  Button,
  DisplayField,
  EmptyState,
  ErrorState,
  FormMessage,
  LoadingState,
  Panel,
  TextAreaField,
} from '../../components/ui/index.ts';
import { ApiError, api } from '../../lib/api.ts';
import { useSession } from '../../lib/auth.ts';
import {
  membershipText,
  useGroup,
  useGroupChange,
  useGroupEvents,
  useGroupMembers,
} from '../../lib/groups.ts';
import { NotFoundPage } from '../NotFoundPage.tsx';
import { PageHeader } from '../PageHeader.tsx';
import { EventCard, Section } from '../events/event-parts.tsx';
import { ClubApplicationForm, GroupForm } from './group-forms.tsx';
import { HelpersPanel } from './HelpersPanel.tsx';
import { VerifiedClubTag } from './group-parts.tsx';

const errorText = (e: unknown) => (e instanceof ApiError ? e.message : 'That didn’t work.');
const smallKey =
  'focus-ring h-11 rounded border px-3 font-display text-xs font-semibold tracking-[0.08em] uppercase disabled:opacity-40';

/** Joining, leaving and event emails (FR-17.5, FR-17.7, FR-17.14). */
function MembershipBox({ group }: { group: GroupDetail }) {
  const { data: user } = useSession();
  const join = useGroupChange(group.id, () =>
    api<{ status: string }>(`/api/v1/groups/${group.id}/membership`, { method: 'POST' }),
  );
  const leave = useGroupChange(group.id, () =>
    api(`/api/v1/groups/${group.id}/membership`, { method: 'DELETE' }),
  );
  const notify = useGroupChange(group.id, (notifyEvents: boolean) =>
    api(`/api/v1/groups/${group.id}/membership/notify`, {
      method: 'PUT',
      body: { notifyEvents },
    }),
  );
  if (user?.kind !== 'operator' || group.suspended) return null;
  const m = group.myMembership;
  const error = join.error ?? leave.error ?? notify.error;
  return (
    <Panel as="div">
      <section aria-label="Your membership" className="flex flex-col gap-3">
        <p>
          {m
            ? membershipText(group)
            : group.joinPolicy === 'open'
              ? 'Anyone can join this group.'
              : group.joinPolicy === 'invite'
                ? 'This group is invite only: a Group Manager has to invite you.'
                : 'A Group Manager approves each request to join.'}
        </p>
        {error && <FormMessage tone="error">{errorText(error)}</FormMessage>}
        <div className="flex flex-wrap gap-3">
          {((!m && group.joinPolicy !== 'invite') || m?.status === 'invited') && (
            <Button disabled={join.isPending} onClick={() => join.mutate(undefined)}>
              {m?.status === 'invited'
                ? 'Accept the invitation'
                : group.joinPolicy === 'open'
                  ? 'Join'
                  : 'Ask to join'}
            </Button>
          )}
          {m && (
            <Button
              variant="secondary"
              disabled={leave.isPending}
              onClick={() => {
                const q =
                  m.status === 'active'
                    ? `Leave ${group.name}? You'll stop seeing the events it shares only with its members.`
                    : null;
                if (q && !window.confirm(q)) return;
                leave.mutate(undefined);
              }}
            >
              {m.status === 'active'
                ? 'Leave the group'
                : m.status === 'invited'
                  ? 'Decline'
                  : 'Withdraw request'}
            </Button>
          )}
        </div>
        {m?.status === 'active' && (
          <label className="flex min-h-11 items-center gap-3">
            <input
              type="checkbox"
              className="size-5 accent-[var(--ro-accent-fill)]"
              checked={m.notifyEvents}
              disabled={notify.isPending}
              onChange={(e) => notify.mutate(e.target.checked)}
            />
            Email me when this group opens an event for requests
          </label>
        )}
      </section>
    </Panel>
  );
}

/** Members, and for Group Managers: approving, removing, managers, inviting (FR-17.3–FR-17.9). */
function MembersSection({ group }: { group: GroupDetail }) {
  const { data: user } = useSession();
  const members = useGroupMembers(group.id, group.permissions.viewMembers);
  const inviteId = useId();
  const [callsigns, setCallsigns] = useState('');
  const [message, setMessage] = useState<{ tone: 'error' | 'success'; text: string } | null>(null);
  const manage = group.permissions.manage;
  const act = useGroupChange(
    group.id,
    ({
      userId,
      action,
    }: {
      userId: string;
      action: 'approve' | 'remove' | 'manager' | 'member';
    }) =>
      action === 'approve'
        ? api(`/api/v1/groups/${group.id}/members/${userId}/approve`, { method: 'POST' })
        : action === 'remove'
          ? api(`/api/v1/groups/${group.id}/members/${userId}`, { method: 'DELETE' })
          : api(`/api/v1/groups/${group.id}/members/${userId}/role`, {
              method: 'PUT',
              body: { role: action },
            }),
  );
  const invite = useGroupChange(group.id, (list: string[]) =>
    api<{ invited: number; newPeople: number }>(`/api/v1/groups/${group.id}/invitations`, {
      method: 'POST',
      body: { people: list },
    }),
  );
  const run = (userId: string, action: 'approve' | 'remove' | 'manager' | 'member') => {
    setMessage(null);
    act.mutate(
      { userId, action },
      { onError: (e) => setMessage({ tone: 'error', text: errorText(e) }) },
    );
  };

  if (!group.permissions.viewMembers) return null;
  return (
    <Section title="Members">
      {message && <FormMessage tone={message.tone}>{message.text}</FormMessage>}
      {members.isPending ? (
        <LoadingState />
      ) : members.isError ? (
        <ErrorState message="Couldn't load the members." onRetry={() => void members.refetch()} />
      ) : (
        <ul aria-label="Members" className="flex flex-col gap-2">
          {members.data.map((m) => (
            <Panel key={m.id} variant="item" as="li">
              <div className="flex flex-wrap items-center gap-3">
                <span className="min-w-0 flex-1">
                  {m.callsign && (
                    <span className="font-readout text-accent-text">{m.callsign} </span>
                  )}
                  {m.fullName}
                  <span className="label-caps ml-2">
                    {m.status === 'pending'
                      ? 'Asked to join'
                      : m.status === 'invited'
                        ? 'Invited'
                        : m.role === 'manager'
                          ? 'Group Manager'
                          : ''}
                  </span>
                  {(m.email || m.mobilePhone) && (
                    <span className="block text-sm text-text-soft">
                      {[m.mobilePhone, m.email].filter(Boolean).join(' · ')}
                    </span>
                  )}
                </span>
                {manage && (
                  <span className="flex flex-wrap gap-2">
                    {m.status === 'pending' && (
                      <button
                        type="button"
                        className={`${smallKey} border-ok text-ok`}
                        disabled={act.isPending}
                        onClick={() => run(m.id, 'approve')}
                      >
                        Approve <span className="sr-only">{m.fullName}</span>
                      </button>
                    )}
                    {m.status === 'active' && (
                      <button
                        type="button"
                        className={`${smallKey} border-accent-text text-accent-text`}
                        disabled={act.isPending}
                        onClick={() => run(m.id, m.role === 'manager' ? 'member' : 'manager')}
                      >
                        {m.role === 'manager' ? 'Make member' : 'Make Group Manager'}{' '}
                        <span className="sr-only">({m.fullName})</span>
                      </button>
                    )}
                    {m.id !== user?.id && (
                      <button
                        type="button"
                        className={`${smallKey} border-alert text-alert`}
                        disabled={act.isPending}
                        onClick={() => {
                          if (window.confirm(`Remove ${m.fullName} from ${group.name}?`))
                            run(m.id, 'remove');
                        }}
                      >
                        {m.status === 'pending' ? 'Decline' : 'Remove'}{' '}
                        <span className="sr-only">{m.fullName}</span>
                      </button>
                    )}
                  </span>
                )}
              </div>
            </Panel>
          ))}
        </ul>
      )}
      {manage && (
        <form
          aria-label="Invite members"
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            const list = callsigns
              .split(/[\s,]+/)
              .map((c) => c.trim())
              .filter(Boolean);
            if (list.length === 0) return;
            setMessage(null);
            invite.mutate(list, {
              onSuccess: (r) => {
                setCallsigns('');
                setMessage({ tone: 'success', text: invitedText(r) });
              },
              onError: (err) => setMessage({ tone: 'error', text: errorText(err) }),
            });
          }}
        >
          <label htmlFor={inviteId} className="label-caps">
            Invite people by callsign or email
          </label>
          <input
            id={inviteId}
            value={callsigns}
            onChange={(e) => setCallsigns(e.target.value)}
            className="focus-ring lcd h-11 px-3 font-readout"
            aria-describedby={`${inviteId}-hint`}
          />
          <p id={`${inviteId}-hint`} className="text-sm text-text-soft">
            Separate them with spaces or commas. Members are invited by callsign or email; people
            who aren’t members yet, by email, get an invitation to HamComms that also joins them to
            the group.
          </p>
          <div>
            <Button
              type="submit"
              variant="secondary"
              disabled={invite.isPending || !callsigns.trim()}
            >
              Send invitations
            </Button>
          </div>
        </form>
      )}
    </Section>
  );
}

/** FR-17.12: a Group Manager emails every member. */
function MessageSection({ group }: { group: GroupDetail }) {
  const [subject, setSubject] = useState('');
  const [text, setText] = useState('');
  const [result, setResult] = useState<{ tone: 'error' | 'success'; text: string } | null>(null);
  const send = useGroupChange(group.id, () =>
    api<{ sent: number }>(`/api/v1/groups/${group.id}/messages`, {
      method: 'POST',
      body: { subject, message: text },
    }),
  );
  return (
    <Section title="Email the members">
      {result && <FormMessage tone={result.tone}>{result.text}</FormMessage>}
      <form
        aria-label="Email the members"
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          setResult(null);
          send.mutate(undefined, {
            onSuccess: (r) => {
              setSubject('');
              setText('');
              setResult({
                tone: 'success',
                text: `Sent to ${r.sent} members. Replies come to you.`,
              });
            },
            onError: (err) => setResult({ tone: 'error', text: errorText(err) }),
          });
        }}
      >
        <DisplayField
          label="Subject"
          value={subject}
          onChange={(e) => setSubject(e.target.value)}
        />
        <TextAreaField
          label="Message"
          rows={5}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <div>
          <Button type="submit" disabled={send.isPending || !subject.trim() || !text.trim()}>
            Send to all members
          </Button>
        </div>
      </form>
    </Section>
  );
}

/** Group Managers: details, logo and the club application (FR-17.1, FR-17.16, FR-17.20). */
/**
 * Applying to be a verified club (FR-17.16), or for a club, changing its name or
 * callsign (FR-17.20): the pending application with Withdraw, the form, or the
 * key that opens it.
 */
function ClubApplication({ group }: { group: GroupDetail }) {
  const [applying, setApplying] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const apply = useGroupChange(group.id, (input: unknown) =>
    api(`/api/v1/groups/${group.id}/club-application`, { method: 'POST', body: input }),
  );
  const withdraw = useGroupChange(group.id, () =>
    api(`/api/v1/groups/${group.id}/club-application`, { method: 'DELETE' }),
  );
  const club = group.kind === 'club';
  return (
    <div className="flex flex-col gap-4">
      {message && <FormMessage tone="success">{message}</FormMessage>}
      {group.pendingApplication ? (
        <Panel variant="item" as="div">
          <p>
            {group.pendingApplication.kind === 'new'
              ? 'Your application to be a verified club is waiting for an Administrator, who will confirm it with the club’s representative.'
              : 'Your change to the club’s name or callsign is waiting for an Administrator.'}
          </p>
          <div>
            <Button
              variant="secondary"
              disabled={withdraw.isPending}
              onClick={() => withdraw.mutate(undefined)}
            >
              Withdraw the application
            </Button>
          </div>
        </Panel>
      ) : applying ? (
        <ClubApplicationForm
          group={group}
          submitLabel={club ? 'Ask for the change' : 'Send application'}
          onSave={async (input) => {
            await apply.mutateAsync(input);
            setApplying(false);
            setMessage('Sent to the Administrators.');
          }}
        />
      ) : (
        <div className="flex flex-col items-start gap-2">
          <p className="text-sm text-text-soft">
            {club
              ? 'A verified club’s name and callsign change only with an Administrator’s approval.'
              : 'Represent an established club? Apply, and an Administrator will confirm with the club’s representative before showing this group as a verified club.'}
          </p>
          <Button variant="secondary" onClick={() => setApplying(true)}>
            {club ? 'Change the name or callsign' : 'Apply to be a verified club'}
          </Button>
        </div>
      )}
    </div>
  );
}

/**
 * FR-17.22: a team's Group Managers find becoming a verified club at the top of
 * its page.
 */
function BecomeClubPanel({ group }: { group: GroupDetail }) {
  return (
    <Panel heading="Become a verified club" className="mb-10 max-w-5xl">
      <ClubApplication group={group} />
    </Panel>
  );
}

function ManageSection({ group }: { group: GroupDetail }) {
  const [editing, setEditing] = useState(false);
  const [message, setMessage] = useState<{ tone: 'error' | 'success'; text: string } | null>(null);
  const logoId = useId();
  const save = useGroupChange(group.id, (input: unknown) =>
    api(`/api/v1/groups/${group.id}`, { method: 'PUT', body: input }),
  );
  const logo = useGroupChange(group.id, async (file: File | null) => {
    if (!file) return api(`/api/v1/groups/${group.id}/logo`, { method: 'DELETE' });
    const body = new FormData();
    body.append('file', file);
    return api(`/api/v1/groups/${group.id}/logo`, { method: 'POST', body });
  });
  return (
    <Section title="Manage the group">
      {message && <FormMessage tone={message.tone}>{message.text}</FormMessage>}
      {editing ? (
        <GroupForm
          group={group}
          submitLabel="Save details"
          onSave={async (input) => {
            await save.mutateAsync(input);
            setEditing(false);
          }}
          onCancel={() => setEditing(false)}
        />
      ) : (
        <div>
          <Button variant="secondary" onClick={() => setEditing(true)}>
            Edit details
          </Button>
        </div>
      )}
      <div className="flex flex-col gap-2">
        <label htmlFor={logoId} className="label-caps">
          Logo (PNG, JPEG or WebP, up to 1 MB)
        </label>
        <input
          id={logoId}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="focus-ring text-sm"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            setMessage(null);
            logo.mutate(file, {
              onSuccess: () => setMessage({ tone: 'success', text: 'Logo saved.' }),
              onError: (err) => setMessage({ tone: 'error', text: errorText(err) }),
            });
          }}
        />
        {group.hasLogo && (
          <div>
            <Button variant="secondary" disabled={logo.isPending} onClick={() => logo.mutate(null)}>
              Remove logo
            </Button>
          </div>
        )}
      </div>
      {/* FR-17.20: a verified club's name and callsign change by application. Teams apply at the top of the page (FR-17.22). */}
      {group.kind === 'club' && <ClubApplication group={group} />}
    </Section>
  );
}

/** Administrators: suspend, remove club status, delete (FR-17.13, FR-17.19). */
function AdministrationSection({ group }: { group: GroupDetail }) {
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);
  const act = useGroupChange(
    group.id,
    ({ action, reason }: { action: string; reason?: string }) => {
      switch (action) {
        case 'suspend':
          return api(`/api/v1/groups/${group.id}/suspension`, { method: 'PUT', body: { reason } });
        case 'lift':
          return api(`/api/v1/groups/${group.id}/suspension`, { method: 'DELETE' });
        case 'unclub':
          return api(`/api/v1/groups/${group.id}/club-status/removal`, {
            method: 'POST',
            body: { reason },
          });
        default:
          return api(`/api/v1/groups/${group.id}`, { method: 'DELETE' });
      }
    },
  );
  const withReason = (action: string, question: string) => {
    const reason = window.prompt(question);
    if (reason === null) return;
    if (!reason.trim()) return setError('Give a reason; it is emailed to the Group Managers.');
    setError(null);
    act.mutate({ action, reason }, { onError: (e) => setError(errorText(e)) });
  };
  return (
    <Section title="Administration">
      {error && <FormMessage tone="error">{error}</FormMessage>}
      <div className="flex flex-wrap gap-3">
        {group.suspended ? (
          <Button
            variant="secondary"
            disabled={act.isPending}
            onClick={() =>
              act.mutate({ action: 'lift' }, { onError: (e) => setError(errorText(e)) })
            }
          >
            Lift the suspension
          </Button>
        ) : (
          <Button
            variant="secondary"
            disabled={act.isPending}
            onClick={() =>
              withReason(
                'suspend',
                `Why are you suspending ${group.name}? This is emailed to its Group Managers.`,
              )
            }
          >
            Suspend group
          </Button>
        )}
        {group.kind === 'club' && (
          <Button
            variant="secondary"
            disabled={act.isPending}
            onClick={() =>
              withReason(
                'unclub',
                `Why are you removing ${group.name}'s verified club status? This is emailed to its Group Managers.`,
              )
            }
          >
            Remove club status
          </Button>
        )}
        <Button
          variant="danger"
          disabled={act.isPending}
          onClick={() => {
            if (!window.confirm(`Delete ${group.name}? Events limited to it become Invite only.`))
              return;
            setError(null);
            act.mutate(
              { action: 'delete' },
              { onSuccess: () => void navigate('/groups'), onError: (e) => setError(errorText(e)) },
            );
          }}
        >
          Delete group
        </Button>
      </div>
    </Section>
  );
}

/** A group's page (FR-17.8): about it, its upcoming events, members and management. */
export function GroupPage() {
  const { id = '' } = useParams();
  const group = useGroup(id);
  const groupEvents = useGroupEvents(id);

  if (group.isPending) return <LoadingState />;
  if (group.isError) {
    if (group.error instanceof ApiError && group.error.status === 404) return <NotFoundPage />;
    return <ErrorState message="Couldn't load this group." onRetry={() => void group.refetch()} />;
  }
  const g = group.data;

  return (
    <>
      <p className="mb-2">
        <Link to="/groups" className="focus-ring text-sm text-accent-text underline">
          ← All groups
        </Link>
      </p>
      <PageHeader title={g.name}>
        <span className="flex flex-wrap items-center gap-3">
          {g.verifiedClub && <VerifiedClubTag />}
          {g.clubCallsign && (
            <span className="font-readout text-accent-text">{g.clubCallsign}</span>
          )}
          <span>{regionLabel(g) ?? ''}</span>
        </span>
      </PageHeader>
      {g.suspended && (
        <div className="mb-4 max-w-5xl">
          <FormMessage tone="error">
            An Administrator suspended this group, so it is hidden from the directory.
            {g.suspensionReason ? ` Reason: ${g.suspensionReason}` : ''}
          </FormMessage>
        </div>
      )}
      {g.permissions.manage && g.kind !== 'club' && <BecomeClubPanel group={g} />}
      <div className="grid max-w-5xl gap-10 xl:grid-cols-2">
        <div className="flex flex-col gap-10">
          {g.hasLogo && (
            <img
              src={`/api/v1/groups/${g.id}/logo`}
              alt={`${g.name} logo`}
              className="max-h-32 w-auto self-start"
            />
          )}
          <MembershipBox group={g} />
          <Section title="About">
            <dl className="flex flex-col gap-3">
              {g.description && (
                <div>
                  <dt className="sr-only">Description</dt>
                  <dd className="whitespace-pre-line">{g.description}</dd>
                </div>
              )}
              <div className="flex flex-col gap-0.5 sm:flex-row sm:gap-4">
                <dt className="label-caps sm:w-36 sm:shrink-0">Members</dt>
                <dd>{g.memberCount}</dd>
              </div>
              <div className="flex flex-col gap-0.5 sm:flex-row sm:gap-4">
                <dt className="label-caps sm:w-36 sm:shrink-0">Joining</dt>
                <dd>{GROUP_JOIN_POLICY_LABELS[g.joinPolicy]}</dd>
              </div>
              {g.website && (
                <div className="flex flex-col gap-0.5 sm:flex-row sm:gap-4">
                  <dt className="label-caps sm:w-36 sm:shrink-0">Website</dt>
                  <dd>
                    <a
                      href={g.website}
                      target="_blank"
                      rel="noopener noreferrer nofollow"
                      className="focus-ring text-accent-text underline"
                    >
                      {g.website} <span className="sr-only">(opens in a new tab)</span>
                    </a>
                  </dd>
                </div>
              )}
              {g.contactEmail && (
                <div className="flex flex-col gap-0.5 sm:flex-row sm:gap-4">
                  <dt className="label-caps sm:w-36 sm:shrink-0">Contact</dt>
                  <dd>
                    <a
                      href={`mailto:${g.contactEmail}`}
                      className="focus-ring text-accent-text underline"
                    >
                      {g.contactEmail}
                    </a>
                  </dd>
                </div>
              )}
            </dl>
          </Section>
          <Section title="Upcoming events">
            {groupEvents.data && groupEvents.data.length > 0 ? (
              <ul aria-label={`Events of ${g.name}`} className="flex flex-col gap-3">
                {groupEvents.data.map((event) => (
                  <EventCard key={event.id} event={event} />
                ))}
              </ul>
            ) : (
              <EmptyState title="No upcoming events you can see" />
            )}
          </Section>
          <p className="text-sm">
            <Link
              to={`/report?type=group&id=${g.id}&name=${encodeURIComponent(g.name)}`}
              className="focus-ring text-accent-text underline"
            >
              Report this group to the Administrators
            </Link>
          </p>
        </div>
        <div className="flex flex-col gap-10">
          <MembersSection group={g} />
          {g.permissions.manage && g.myMembership?.role === 'manager' && (
            <MessageSection group={g} />
          )}
          {/* FR-11.9: members (and Administrators) see the group's helpers. */}
          {(g.permissions.manage ||
            g.permissions.administer ||
            g.myMembership?.status === 'active') && (
            <HelpersPanel group={g} canManage={g.permissions.manage || g.permissions.administer} />
          )}
          {g.permissions.manage && <ManageSection group={g} />}
          {g.permissions.administer && <AdministrationSection group={g} />}
        </div>
      </div>
    </>
  );
}

/** What a group invitation did: members invited, and new people invited to HamComms (FR-3.13). */
function invitedText({ invited, newPeople }: { invited: number; newPeople: number }) {
  const parts = [
    invited > 0 && `Invited ${invited} ${invited === 1 ? 'member' : 'members'}`,
    newPeople > 0 &&
      `invited ${newPeople} new ${newPeople === 1 ? 'person' : 'people'} to HamComms`,
  ].filter(Boolean) as string[];
  if (parts.length === 0) return 'Everyone listed is already a member or invited.';
  const text = parts.join(' and ');
  return `${text[0]!.toUpperCase()}${text.slice(1)}; we emailed them.`;
}
