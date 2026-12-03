import { EmptyState, ErrorState, LoadingState, SlotMeter } from '../../components/ui/index.ts';
import { useSession } from '../../lib/auth.ts';
import { formatOpenHours, formatTime } from '../../lib/format.ts';
import { useTeam } from '../../lib/staffing.ts';
import { stationLabel } from './coverage-utils.ts';
import { useCurrentRace } from './race-context.ts';

/**
 * The race team (FR-10.3): who is at each station. Phone numbers and email
 * addresses appear only for people who share them, or when the viewer may
 * always see them (race managers).
 */
export function TeamPage() {
  const race = useCurrentRace();
  const team = useTeam(race.id);
  const { data: user } = useSession();

  if (team.isPending) return <LoadingState />;
  if (team.isError)
    return <ErrorState message="Couldn't load the team." onRetry={() => void team.refetch()} />;
  const stations = team.data.stations.filter((s) => s.members.length > 0);
  if (stations.length === 0)
    return (
      <EmptyState title="Nobody assigned yet">
        The team appears here as stations are staffed.
      </EmptyState>
    );

  return (
    <div className="flex max-w-3xl flex-col gap-4">
      <p className="text-text-soft">
        Contact details are shown for people who chose to share them.
      </p>
      <ul aria-label="Race team" className="flex flex-col gap-3">
        {stations.map((s) => (
          <li key={s.id} className="lcd flex flex-col gap-3 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-lg font-bold tracking-[0.04em] uppercase">
                {stationLabel(s)}
              </h2>
              <SlotMeter filled={s.members.length} needed={s.slots} />
            </div>
            <p className="font-readout text-sm">
              {formatOpenHours(s.opensAt, s.closesAt, race.timeZone)}
            </p>
            <ul aria-label={`Team at ${s.name}`} className="flex flex-col gap-2">
              {s.members.map((m) => (
                <li key={m.userId} className="flex flex-col border-t border-line-subtle pt-2">
                  <span>
                    {m.fullName}
                    {m.callsign && (
                      <span className="ml-2 font-readout text-accent-text">{m.callsign}</span>
                    )}
                    {m.userId === user?.id && <span className="label-caps ml-2">You</span>}
                  </span>
                  <span className="font-readout text-sm">
                    {formatTime(m.startsAt, race.timeZone)}–{formatTime(m.endsAt, race.timeZone)}
                  </span>
                  <span className="flex flex-wrap gap-x-4 text-sm">
                    {m.phone && (
                      <a className="focus-ring text-accent-text underline" href={`tel:${m.phone}`}>
                        {m.phone}
                      </a>
                    )}
                    {m.email && (
                      <a
                        className="focus-ring break-all text-accent-text underline"
                        href={`mailto:${m.email}`}
                      >
                        {m.email}
                      </a>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
    </div>
  );
}
