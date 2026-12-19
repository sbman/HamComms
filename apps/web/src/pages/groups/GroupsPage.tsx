import { useId, useState } from 'react';
import { Link } from 'react-router';
import { EmptyState, ErrorState, LoadingState, Panel } from '../../components/ui/index.ts';
import { useSession } from '../../lib/auth.ts';
import { useGroups } from '../../lib/groups.ts';
import { PageHeader } from '../PageHeader.tsx';
import { GroupCard } from './group-parts.tsx';

const primaryLink =
  'focus-ring inline-flex h-11 items-center rounded bg-accent px-5 font-display text-sm font-bold tracking-[0.1em] text-on-accent uppercase';
const secondaryLink =
  'focus-ring key-face inline-flex h-11 items-center px-5 font-display text-sm font-semibold tracking-[0.08em] uppercase';

/** The group directory and your groups (FR-17.8). */
export function GroupsPage() {
  const { data: user } = useSession();
  const searchId = useId();
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  const mine = useGroups({ mine: true });
  const all = useGroups({ q });

  return (
    <div className="flex flex-col gap-10">
      <div>
        <PageHeader title="Groups">
          Teams and verified clubs. Members see the events their groups share with them.
        </PageHeader>
        {user?.isEventAdmin && (
          <p className="flex flex-wrap gap-3">
            <Link to="/groups/new" className={primaryLink}>
              New group
            </Link>
            <Link to="/groups/apply-club" className={secondaryLink}>
              Apply for a club
            </Link>
          </p>
        )}
      </div>

      {mine.data && mine.data.length > 0 && (
        <Panel heading="Your groups">
          <ul aria-label="Your groups" className="grid max-w-5xl gap-3 lg:grid-cols-2">
            {mine.data.map((group) => (
              <GroupCard key={group.id} group={group} />
            ))}
          </ul>
          {mine.data.some((g) => g.kind !== 'club' && g.myMembership?.role === 'manager') && (
            <p className="text-sm text-text-soft">
              Does a team you manage represent an established club? Open it and choose{' '}
              <strong>Apply to be a verified club</strong>, at the top of its page.
            </p>
          )}
        </Panel>
      )}

      <Panel heading="All groups">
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
          <button type="submit" className={secondaryLink}>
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
          <ul aria-label="All groups" className="grid max-w-5xl gap-3 lg:grid-cols-2">
            {all.data.map((group) => (
              <GroupCard key={group.id} group={group} />
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}
