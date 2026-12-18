import { EVENT_STATUS_LABELS, type EventStatus } from '@hamcomms/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import {
  Button,
  DisplayField,
  EmptyState,
  ErrorState,
  FormMessage,
  LoadingState,
} from '../../components/ui/index.ts';
import { api, ApiError } from '../../lib/api.ts';
import { PageHeader } from '../PageHeader.tsx';

interface EventRow {
  id: string;
  name: string;
  eventTypeName: string;
  startDate: string;
  endDate: string;
  status: EventStatus;
}
interface Retention {
  policy: {
    archiveAfterMonths: number;
    removeAfterYears: number;
    dormantAfterYears: number;
    auditKeepYears: number;
    noticeDays: number;
  };
  toArchive: EventRow[];
  toRemove: (EventRow & {
    noticeSentAt: string | null;
    removableFrom: string | null;
    removable: boolean;
  })[];
  exempt: (EventRow & { reason: string; exemptAt: string | null })[];
  toClose: {
    id: string;
    fullName: string;
    callsign: string | null;
    lastLoginAt: string | null;
    noticeSentAt: string | null;
    closableFrom: string | null;
    blocked: string | null;
    closable: boolean;
  }[];
}

const KEY = ['retention'] as const;
const th = 'label-caps border-b border-line px-3 py-2.5 text-left font-semibold';
const td = 'border-b border-line-subtle px-3 py-3 align-middle';
const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString() : '—');

/** A table of due records with a checkbox each, and one action for the ticked ones. */
function DueTable<T extends { id: string }>({
  caption,
  rows,
  columns,
  selectable,
  action,
  confirm,
  onAction,
}: {
  caption: string;
  rows: T[];
  columns: { heading: string; cell: (row: T) => ReactNode }[];
  selectable: (row: T) => boolean;
  action: string;
  confirm: (n: number) => string;
  onAction: (ids: string[]) => Promise<unknown>;
}) {
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const choosable = rows.filter(selectable);
  const toggle = (id: string, on: boolean) =>
    setPicked((p) => (on ? [...p, id] : p.filter((x) => x !== id)));
  return (
    <div className="flex flex-col gap-3">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] border-collapse">
          <caption className="sr-only">{caption}</caption>
          <thead>
            <tr>
              <th scope="col" className={th}>
                <span className="sr-only">Choose</span>
              </th>
              {columns.map((c) => (
                <th key={c.heading} scope="col" className={th}>
                  {c.heading}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id}>
                <td className={td}>
                  {selectable(row) && (
                    <input
                      type="checkbox"
                      aria-label={`Choose ${String((row as { name?: string; fullName?: string }).name ?? (row as { fullName?: string }).fullName)}`}
                      className="focus-ring size-5 accent-[var(--ro-accent-fill)]"
                      checked={picked.includes(row.id)}
                      onChange={(e) => toggle(row.id, e.target.checked)}
                    />
                  )}
                </td>
                {columns.map((c) => (
                  <td key={c.heading} className={td}>
                    {c.cell(row)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap gap-3">
        <Button
          variant="secondary"
          disabled={choosable.length === 0}
          onClick={() => setPicked(choosable.map((r) => r.id))}
        >
          Choose all that can be chosen
        </Button>
        <Button
          variant={action.startsWith('Remove') || action.startsWith('Close') ? 'danger' : 'primary'}
          disabled={picked.length === 0 || busy}
          onClick={async () => {
            if (!window.confirm(confirm(picked.length))) return;
            setBusy(true);
            try {
              await onAction(picked);
              setPicked([]);
            } finally {
              setBusy(false);
            }
          }}
        >
          {action} ({picked.length})
        </Button>
      </div>
    </div>
  );
}

/**
 * FR-15.9–FR-15.15: what is due under the data retention policy, and the
 * Administrators' tools to act on it. Nothing happens on its own.
 */
export function RetentionPage() {
  const queryClient = useQueryClient();
  const data = useQuery({
    queryKey: KEY,
    queryFn: ({ signal }) => api<Retention>('/api/v1/admin/retention', { signal }),
  });
  const [message, setMessage] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [exempting, setExempting] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const act = async (path: string, ids: string[], done: (n: number) => string) => {
    setMessage(null);
    try {
      const { changed } = await api<{ changed: number }>(`/api/v1/admin/retention/${path}`, {
        method: 'POST',
        body: { ids },
      });
      setMessage({ tone: 'success', text: done(changed) });
    } catch (e) {
      setMessage({ tone: 'error', text: e instanceof ApiError ? e.message : 'That didn’t work.' });
    }
    await queryClient.invalidateQueries({ queryKey: KEY });
  };
  const notices = useMutation({
    mutationFn: () => api<{ sent: number }>('/api/v1/admin/retention/notices', { method: 'POST' }),
    onSuccess: ({ sent }) => {
      setMessage({ tone: 'success', text: `${sent} ${sent === 1 ? 'notice' : 'notices'} sent.` });
      void queryClient.invalidateQueries({ queryKey: KEY });
    },
  });
  const exemption = async (eventId: string, value: string | null) => {
    setMessage(null);
    try {
      await api(`/api/v1/admin/retention/exempt/${eventId}`, {
        method: value ? 'PUT' : 'DELETE',
        ...(value ? { body: { reason: value } } : {}),
      });
      setExempting(null);
      setReason('');
    } catch (e) {
      setMessage({ tone: 'error', text: e instanceof ApiError ? e.message : 'Not saved.' });
    }
    await queryClient.invalidateQueries({ queryKey: KEY });
  };

  if (data.isPending) return <LoadingState />;
  if (data.isError)
    return (
      <ErrorState message="Couldn’t load the retention view." onRetry={() => void data.refetch()} />
    );
  const { policy, toArchive, toRemove, exempt, toClose } = data.data;
  const eventName = (e: EventRow) => (
    <Link to={`/events/${e.id}`} className="focus-ring text-accent-text underline">
      {e.name}
    </Link>
  );

  return (
    <div className="flex max-w-5xl flex-col gap-10">
      <PageHeader title="Retention">
        Under the data retention policy (Settings), completed and cancelled events are due for
        archiving {policy.archiveAfterMonths} months after they end and for removal{' '}
        {policy.removeAfterYears} years after; accounts not signed in to for{' '}
        {policy.dormantAfterYears} years are due for closing. Event Administrators and members are
        emailed {policy.noticeDays} days before removal or closing. Nothing happens until you choose
        it here.
      </PageHeader>
      {message && <FormMessage tone={message.tone}>{message.text}</FormMessage>}
      <div>
        <Button variant="secondary" disabled={notices.isPending} onClick={() => notices.mutate()}>
          Send notices now
        </Button>
        <p className="mt-2 text-sm text-text-soft">
          Notices are also sent each night for anything newly due. Sending one removes nothing.
        </p>
      </div>

      <section aria-labelledby="archive-heading" className="flex flex-col gap-3">
        <h2 id="archive-heading" className="label-caps">
          Events due for archiving ({toArchive.length})
        </h2>
        {toArchive.length === 0 ? (
          <EmptyState title="Nothing due" />
        ) : (
          <DueTable
            caption="Events due for archiving"
            rows={toArchive}
            columns={[
              { heading: 'Event', cell: eventName },
              { heading: 'Type', cell: (e) => e.eventTypeName },
              { heading: 'Ended', cell: (e) => e.endDate },
              { heading: 'Status', cell: (e) => EVENT_STATUS_LABELS[e.status] },
            ]}
            selectable={() => true}
            action="Archive"
            confirm={(n) =>
              `Archive ${n} ${n === 1 ? 'event' : 'events'}? They become read-only and hidden from everyday lists.`
            }
            onAction={(ids) => act('archive', ids, (n) => `${n} archived.`)}
          />
        )}
      </section>

      <section aria-labelledby="remove-heading" className="flex flex-col gap-3">
        <h2 id="remove-heading" className="label-caps">
          Archived events due for removal ({toRemove.length})
        </h2>
        <p className="text-sm text-text-soft">
          Removal deletes the event and everything in it, including files, for good; operators who
          worked it keep a short history entry. An event can be removed once its Event
          Administrators have had their notice for {policy.noticeDays} days.
        </p>
        {toRemove.length === 0 ? (
          <EmptyState title="Nothing due" />
        ) : (
          <DueTable
            caption="Archived events due for removal"
            rows={toRemove}
            columns={[
              { heading: 'Event', cell: eventName },
              { heading: 'Ended', cell: (e) => e.endDate },
              {
                heading: 'Notice',
                cell: (e) =>
                  e.removable
                    ? e.noticeSentAt
                      ? `Sent ${day(e.noticeSentAt)}`
                      : 'Nobody to notify'
                    : e.noticeSentAt
                      ? `Sent ${day(e.noticeSentAt)}; removable from ${day(e.removableFrom)}`
                      : 'Not sent yet',
              },
              {
                heading: 'Keep',
                cell: (e) =>
                  exempting === e.id ? (
                    <form
                      className="flex flex-wrap items-end gap-2"
                      onSubmit={(ev) => {
                        ev.preventDefault();
                        void exemption(e.id, reason);
                      }}
                    >
                      <DisplayField
                        label="Reason"
                        value={reason}
                        onChange={(ev) => setReason(ev.target.value)}
                      />
                      <Button type="submit" variant="secondary" disabled={reason.trim().length < 3}>
                        Keep it
                      </Button>
                    </form>
                  ) : (
                    <Button variant="secondary" onClick={() => setExempting(e.id)}>
                      Keep for reference… <span className="sr-only">{e.name}</span>
                    </Button>
                  ),
              },
            ]}
            selectable={(e) => e.removable}
            action="Remove"
            confirm={(n) =>
              `Permanently remove ${n} ${n === 1 ? 'event' : 'events'} and everything in them? This can’t be undone, apart from restoring a backup.`
            }
            onAction={(ids) => act('remove', ids, (n) => `${n} removed.`)}
          />
        )}
      </section>

      {exempt.length > 0 && (
        <section aria-labelledby="exempt-heading" className="flex flex-col gap-3">
          <h2 id="exempt-heading" className="label-caps">
            Kept for reference ({exempt.length})
          </h2>
          <ul className="flex flex-col gap-2">
            {exempt.map((e) => (
              <li key={e.id} className="lcd flex flex-wrap items-center gap-3 p-3">
                {eventName(e)}
                <span className="text-sm text-text-soft">{e.reason}</span>
                <Button variant="secondary" onClick={() => void exemption(e.id, null)}>
                  Stop keeping <span className="sr-only">{e.name}</span>
                </Button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="close-heading" className="flex flex-col gap-3">
        <h2 id="close-heading" className="label-caps">
          Accounts due for closing ({toClose.length})
        </h2>
        <p className="text-sm text-text-soft">
          Closing removes the profile, contact details, home location and gear; history and reports
          stay under “Former member”. An account can be closed {policy.noticeDays} days after its
          notice if the member hasn’t signed in since.
        </p>
        {toClose.length === 0 ? (
          <EmptyState title="Nothing due" />
        ) : (
          <DueTable
            caption="Accounts due for closing"
            rows={toClose}
            columns={[
              {
                heading: 'Member',
                cell: (u) => (
                  <Link
                    to={`/admin/operators/${u.id}`}
                    className="focus-ring text-accent-text underline"
                  >
                    {u.callsign ? `${u.callsign} ${u.fullName}` : u.fullName}
                  </Link>
                ),
              },
              { heading: 'Last sign-in', cell: (u) => day(u.lastLoginAt) },
              {
                heading: 'Notice',
                cell: (u) =>
                  u.blocked
                    ? u.blocked
                    : u.noticeSentAt
                      ? `Sent ${day(u.noticeSentAt)}${u.closable ? '' : `; closable from ${day(u.closableFrom)}`}`
                      : 'Not sent yet',
              },
            ]}
            selectable={(u) => u.closable && !u.blocked}
            action="Close"
            confirm={(n) => `Close ${n} ${n === 1 ? 'account' : 'accounts'}? This can’t be undone.`}
            onAction={(ids) => act('close', ids, (n) => `${n} closed.`)}
          />
        )}
      </section>
    </div>
  );
}
