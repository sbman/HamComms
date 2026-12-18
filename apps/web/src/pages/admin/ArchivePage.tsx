import { ARCHIVE_TYPES, EVENT_STATUS_LABELS, type ArchiveType } from '@hamcomms/shared';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import {
  Button,
  DisplayField,
  EmptyState,
  ErrorState,
  FormMessage,
  LoadingState,
  Softkey,
  SoftkeyBar,
} from '../../components/ui/index.ts';
import { useArchive, useArchiveChange, useEventsToArchive } from '../../lib/admin.ts';
import { ApiError } from '../../lib/api.ts';
import { formatEventDates } from '../../lib/format.ts';
import { PageHeader } from '../PageHeader.tsx';
import { useSession } from '../../lib/auth.ts';

const TYPE_LABELS: Record<ArchiveType, string> = {
  events: 'Events',
  users: 'People',
  reports: 'Reports',
};
const TYPE_NOUNS: Record<ArchiveType, [string, string]> = {
  events: ['event', 'events'],
  users: ['account', 'accounts'],
  reports: ['report', 'reports'],
};
const th = 'label-caps border-b border-line p-3 text-left font-normal';
const td = 'border-b border-line-subtle p-3 align-top';

/** Archiving (FR-15): archive events in bulk, and find and unarchive archived records. */
export function ArchivePage() {
  const [message, setMessage] = useState<{ tone: 'error' | 'success'; text: string } | null>(null);
  return (
    <>
      <PageHeader title="Archive">
        Archived events, accounts and reports are hidden from everyday lists but kept, and can be
        unarchived at any time. Nothing is archived automatically.
      </PageHeader>
      <div className="flex max-w-5xl flex-col gap-10">
        {message && <FormMessage tone={message.tone}>{message.text}</FormMessage>}
        <ArchiveEvents onMessage={setMessage} />
        <Archived onMessage={setMessage} />
      </div>
    </>
  );
}

type Notify = (m: { tone: 'error' | 'success'; text: string } | null) => void;
const failed = (e: unknown) =>
  e instanceof ApiError ? e.message : 'That change could not be saved.';

/** FR-15.7: choose several events, e.g. all completed before a date, and archive them. */
function ArchiveEvents({ onMessage }: { onMessage: Notify }) {
  const [before, setBefore] = useState('');
  const candidates = useEventsToArchive(before || undefined);
  const change = useArchiveChange();
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const list = candidates.data ?? [];
  const selected = list.filter((r) => chosen.has(r.id));
  const toggle = (id: string) =>
    setChosen((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <section aria-labelledby="archive-events" className="flex flex-col gap-3">
      <h2
        id="archive-events"
        className="font-display text-lg font-bold tracking-[0.06em] text-accent-text uppercase"
      >
        Archive events
      </h2>
      <div className="flex flex-wrap items-end gap-3">
        <div className="w-60">
          <DisplayField
            label="Completed events that ended before"
            type="date"
            value={before}
            onChange={(e) => {
              setBefore(e.target.value);
              setChosen(new Set());
            }}
            hint={before ? undefined : 'Leave empty to list every event not yet archived.'}
          />
        </div>
        <Button
          variant="secondary"
          disabled={list.length === 0}
          onClick={() => setChosen(new Set(list.map((r) => r.id)))}
        >
          Select all listed
        </Button>
        <Button
          disabled={selected.length === 0 || change.isPending}
          onClick={() => {
            const names = selected.map((r) => r.name).join(', ');
            if (
              !window.confirm(
                `Archive ${selected.length} ${selected.length === 1 ? 'event' : 'events'}: ${names}? Their stations, requests, assignments and reports go with them, and they become read-only. History is kept.`,
              )
            )
              return;
            onMessage(null);
            change.mutate(
              { type: 'events', ids: selected.map((r) => r.id), archived: true },
              {
                onSuccess: ({ changed }) => {
                  setChosen(new Set());
                  onMessage({
                    tone: 'success',
                    text: `${changed} ${changed === 1 ? 'event' : 'events'} archived.`,
                  });
                },
                onError: (e) => onMessage({ tone: 'error', text: failed(e) }),
              },
            );
          }}
        >
          Archive selected ({selected.length})
        </Button>
      </div>
      {candidates.isPending ? (
        <LoadingState />
      ) : candidates.isError ? (
        <ErrorState message="Couldn't load the events." onRetry={() => void candidates.refetch()} />
      ) : list.length === 0 ? (
        <p className="text-text-soft">No events match.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse">
            <caption className="sr-only">Events that can be archived</caption>
            <thead>
              <tr>
                <th scope="col" className={th}>
                  <span className="sr-only">Select</span>
                </th>
                <th scope="col" className={th}>
                  Event
                </th>
                <th scope="col" className={th}>
                  Dates
                </th>
                <th scope="col" className={th}>
                  Status
                </th>
              </tr>
            </thead>
            <tbody>
              {list.map((r) => (
                <tr key={r.id}>
                  <td className={td}>
                    <input
                      type="checkbox"
                      id={`pick-${r.id}`}
                      checked={chosen.has(r.id)}
                      onChange={() => toggle(r.id)}
                      className="focus-ring size-5 accent-[var(--ro-accent-fill)]"
                    />
                  </td>
                  <td className={td}>
                    <label htmlFor={`pick-${r.id}`}>{r.name}</label>
                  </td>
                  <td className={`${td} font-readout text-sm`}>
                    {formatEventDates(r.startDate, r.endDate)}
                  </td>
                  <td className={td}>{EVENT_STATUS_LABELS[r.status]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

/** FR-15.4: archived records, searched and filtered, each with Unarchive. */
function Archived({ onMessage }: { onMessage: Notify }) {
  const [params, setParams] = useSearchParams();
  // FR-15.4: Event Administrators see their own events and reports, not accounts.
  const { data: me } = useSession();
  const types = ARCHIVE_TYPES.filter((t) => me?.isAdmin || t !== 'users');
  const type = (types as readonly string[]).includes(params.get('type') ?? '')
    ? (params.get('type') as ArchiveType)
    : 'events';
  const q = params.get('q') ?? '';
  const from = params.get('from') ?? '';
  const until = params.get('until') ?? '';
  const page = Math.max(1, Number(params.get('page')) || 1);
  const [search, setSearch] = useState(q);
  const archive = useArchive({
    type,
    q: q || undefined,
    from: from || undefined,
    until: until || undefined,
    page,
  });
  const change = useArchiveChange();
  const set = (changes: Record<string, string | undefined>) =>
    setParams((current) => {
      const next = new URLSearchParams(current);
      for (const [k, v] of Object.entries(changes)) {
        if (v) next.set(k, v);
        else next.delete(k);
      }
      if (!('page' in changes)) next.delete('page');
      return next;
    });
  const [noun, nouns] = TYPE_NOUNS[type];
  const total = archive.data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / (archive.data?.pageSize ?? 25)));

  return (
    <section aria-labelledby="archived" className="flex flex-col gap-3">
      <h2
        id="archived"
        className="font-display text-lg font-bold tracking-[0.06em] text-accent-text uppercase"
      >
        Archived
      </h2>
      <SoftkeyBar label="Archived records">
        {types.map((t, i) => (
          <Softkey
            key={t}
            fkey={`F${i + 1}`}
            label={TYPE_LABELS[t]}
            active={t === type}
            onClick={() => {
              setSearch('');
              setParams(new URLSearchParams({ type: t }));
            }}
          />
        ))}
      </SoftkeyBar>
      <form
        role="search"
        aria-label={`Find archived ${nouns}`}
        className="grid gap-3 sm:grid-cols-[2fr_1fr_1fr_auto] sm:items-end"
        onSubmit={(e) => {
          e.preventDefault();
          set({ q: search.trim() || undefined });
        }}
      >
        <DisplayField
          label="Search"
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <DisplayField
          label={type === 'users' ? 'Archived from' : 'Event date from'}
          type="date"
          value={from}
          onChange={(e) => set({ from: e.target.value || undefined })}
        />
        <DisplayField
          label={type === 'users' ? 'Archived until' : 'Event date until'}
          type="date"
          value={until}
          onChange={(e) => set({ until: e.target.value || undefined })}
        />
        <Button type="submit">Search</Button>
      </form>
      {archive.isPending ? (
        <LoadingState />
      ) : archive.isError ? (
        <ErrorState message="Couldn't load the archive." onRetry={() => void archive.refetch()} />
      ) : total === 0 ? (
        <EmptyState title={`No archived ${nouns}`}>
          {q || from || until ? 'Try other words or dates.' : null}
        </EmptyState>
      ) : (
        <>
          <p aria-live="polite" className="label-caps">
            {total} archived {total === 1 ? noun : nouns}
          </p>
          <ul aria-label={`Archived ${nouns}`} className="flex flex-col gap-2">
            {archive.data.records.map((r) => (
              <li key={r.id} className="lcd flex flex-wrap items-center justify-between gap-3 p-3">
                <div className="flex min-w-48 flex-1 flex-col gap-0.5">
                  {r.type === 'events' ? (
                    <Link
                      to={`/events/${r.id}`}
                      className="focus-ring font-bold text-accent-text underline-offset-4 hover:underline"
                    >
                      {r.title}
                    </Link>
                  ) : r.type === 'users' ? (
                    <Link
                      to={`/admin/operators/${r.id}`}
                      className="focus-ring font-bold text-accent-text underline-offset-4 hover:underline"
                    >
                      {r.title}
                    </Link>
                  ) : (
                    <span className="font-bold">{r.title}</span>
                  )}
                  <span className="text-sm text-text-soft">{r.detail}</span>
                  <span className="font-readout text-xs text-label">
                    {r.date && `${r.type === 'users' ? 'Last sign-in' : 'Event'} ${r.date} · `}
                    Archived {new Date(r.archivedAt).toLocaleDateString()}
                  </span>
                </div>
                <Button
                  variant="secondary"
                  disabled={change.isPending}
                  onClick={() => {
                    if (!window.confirm(`Unarchive ${r.title}? It returns to everyday lists.`))
                      return;
                    onMessage(null);
                    change.mutate(
                      { type: r.type, ids: [r.id], archived: false },
                      {
                        onSuccess: () =>
                          onMessage({ tone: 'success', text: `${r.title} unarchived.` }),
                        onError: (e) => onMessage({ tone: 'error', text: failed(e) }),
                      },
                    );
                  }}
                >
                  Unarchive <span className="sr-only">{r.title}</span>
                </Button>
              </li>
            ))}
          </ul>
          {pages > 1 && (
            <nav aria-label="Pages" className="flex items-center gap-3">
              <Button
                variant="secondary"
                disabled={page <= 1}
                onClick={() => set({ page: String(page - 1) })}
              >
                Previous <span className="sr-only">page</span>
              </Button>
              <span className="font-readout">
                Page {page} of {pages}
              </span>
              <Button
                variant="secondary"
                disabled={page >= pages}
                onClick={() => set({ page: String(page + 1) })}
              >
                Next <span className="sr-only">page</span>
              </Button>
            </nav>
          )}
        </>
      )}
    </section>
  );
}
