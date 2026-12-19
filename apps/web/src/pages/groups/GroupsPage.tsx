import { useId, useState } from 'react';
import { Link, Navigate, Outlet } from 'react-router';
import {
  EmptyState,
  ErrorState,
  LoadingState,
  Panel,
  SoftkeyBar,
  SoftkeyLink,
} from '../../components/ui/index.ts';
import { useSession } from '../../lib/auth.ts';
import { useGroups } from '../../lib/groups.ts';
import { PageHeader } from '../PageHeader.tsx';
import { InsideSectionKeys } from '../section-keys.ts';
import { GroupCard } from './group-parts.tsx';

const secondaryButton =
  'focus-ring key-face inline-flex h-11 items-center px-5 font-display text-sm font-semibold tracking-[0.08em] uppercase';

/**
 * The Groups page (FR-17.23): My Groups, Find Groups and, for Event
 * Administrators, New Group, switched with section keys (Style Guide §6.2).
 */
export function GroupsLayout() {
  const { data: user } = useSession();
  return (
    <>
      <PageHeader title="Groups">
        Teams and verified clubs. Members see the events their groups share with them.
      </PageHeader>
      <nav aria-label="Groups sections" className="mb-6 max-w-xl">
        <SoftkeyBar label="Groups sections">
          <SoftkeyLink to="/groups/mine" fkey="F1" label="My Groups" />
          <SoftkeyLink to="/groups/find" fkey="F2" label="Find Groups" />
          {user?.isEventAdmin && <SoftkeyLink to="/groups/new" fkey="F3" label="New Group" />}
        </SoftkeyBar>
      </nav>
      <InsideSectionKeys value>
        <Outlet />
      </InsideSectionKeys>
    </>
  );
}

/** `/groups` opens My Groups, or Find Groups for a member in no group (FR-17.23). */
export function GroupsStart() {
  const mine = useGroups({ mine: true });
  if (mine.isPending) return <LoadingState />;
  return <Navigate to={(mine.data ?? []).length > 0 ? '/groups/mine' : '/groups/find'} replace />;
}

/** My Groups (FR-17.23). */
export function MyGroupsPage() {
  const mine = useGroups({ mine: true });
  if (mine.isPending) return <LoadingState />;
  if (mine.isError)
    return <ErrorState message="Couldn't load your groups." onRetry={() => void mine.refetch()} />;
  const groups = mine.data;
  return (
    <div className="flex max-w-5xl flex-col gap-4">
      {groups.length === 0 ? (
        <EmptyState title="You aren’t in any groups yet">
          Find one to join in{' '}
          <Link to="/groups/find" className="focus-ring text-accent-text underline">
            Find Groups
          </Link>
          .
        </EmptyState>
      ) : (
        <Panel heading="Your groups">
          <ul aria-label="Your groups" className="grid gap-3 lg:grid-cols-2">
            {groups.map((group) => (
              <GroupCard key={group.id} group={group} />
            ))}
          </ul>
          {groups.some((g) => g.kind !== 'club' && g.myMembership?.role === 'manager') && (
            <p className="text-sm text-text-soft">
              Does a team you manage represent an established club? Open it and choose{' '}
              <strong>Apply to be a verified club</strong>, at the top of its page.
            </p>
          )}
        </Panel>
      )}
    </div>
  );
}

/** Find Groups: the directory and its search (FR-17.8, FR-17.23). */
export function FindGroupsPage() {
  const searchId = useId();
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  const all = useGroups({ q });
  return (
    <Panel heading="All groups" className="max-w-5xl">
      <form
        role="search"
        className="flex max-w-xl flex-wrap items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          setQ(text.trim());
        }}
      >
        <div className="flex min-w-64 flex-1 flex-col gap-1.5">
          <label htmlFor={searchId} className="label-caps">
            Name or region
          </label>
          <input
            id={searchId}
            type="search"
            value={text}
            onChange={(e) => setText(e.target.value)}
            className="focus-ring lcd h-11 px-3"
          />
        </div>
        <button type="submit" className={secondaryButton}>
          Search
        </button>
      </form>
      {all.isPending ? (
        <LoadingState />
      ) : all.isError ? (
        <ErrorState message="Couldn't load the groups." onRetry={() => void all.refetch()} />
      ) : all.data.length === 0 ? (
        <EmptyState title={q ? 'No groups match' : 'No groups yet'} />
      ) : (
        <ul aria-label="All groups" className="grid gap-3 lg:grid-cols-2">
          {all.data.map((group) => (
            <GroupCard key={group.id} group={group} />
          ))}
        </ul>
      )}
    </Panel>
  );
}
