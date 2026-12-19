import { regionLabel, type GroupRef, type GroupSummary } from '@hamcomms/shared';
import { Link } from 'react-router';
import { Panel } from '../../components/ui/index.ts';
import { membershipText } from '../../lib/groups.ts';

/** "Verified club", shown on a club's page and its events (FR-17.15). */
export function VerifiedClubTag() {
  return (
    <span className="inline-flex items-center rounded-[2px] bg-accent px-2.5 py-1 font-readout text-sm text-on-accent uppercase">
      Verified club
    </span>
  );
}

/** A group's name as a link, with its verified-club mark. */
export function GroupLink({ group }: { group: GroupRef }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <Link to={`/groups/${group.id}`} className="focus-ring text-accent-text underline">
        {group.name}
      </Link>
      {group.verifiedClub && <VerifiedClubTag />}
    </span>
  );
}

/** One group in a list (FR-17.8). */
export function GroupCard({ group }: { group: GroupSummary }) {
  const mine = membershipText(group);
  return (
    <Panel variant="item" as="li">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <Link
          to={`/groups/${group.id}`}
          className="focus-ring font-display text-xl font-bold tracking-[0.04em] text-accent-text uppercase underline-offset-4 hover:underline"
        >
          {group.name}
        </Link>
        <span className="flex flex-wrap gap-2">
          {group.verifiedClub && <VerifiedClubTag />}
          {group.suspended && (
            <span className="inline-flex items-center rounded-[2px] border border-alert px-2.5 py-1 font-readout text-sm text-alert uppercase">
              Suspended
            </span>
          )}
        </span>
      </div>
      <p className="text-text-soft">
        {[
          regionLabel(group),
          `${group.memberCount} ${group.memberCount === 1 ? 'member' : 'members'}`,
        ]
          .filter(Boolean)
          .join(' · ')}
      </p>
      {group.description && <p className="line-clamp-2">{group.description}</p>}
      {mine && <p className="label-caps">{mine}</p>}
    </Panel>
  );
}
