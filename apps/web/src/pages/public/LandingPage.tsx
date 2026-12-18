import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { EmptyState, ErrorState, LoadingState, Select } from '../../components/ui/index.ts';
import { usePublicEvents } from '../../lib/search.ts';
import { publicRegion } from '../../lib/public-summary.ts';
import { PublicSummaryCard } from './PublicSummaryCard.tsx';

const linkKey =
  'focus-ring inline-flex h-11 items-center rounded px-5 font-display text-sm font-bold tracking-[0.1em] uppercase';

/**
 * The public landing page (FR-20.1–FR-20.5): what HamComms is, how to join,
 * and upcoming public events as summaries with no names, places or people.
 */
export function LandingPage() {
  const [filters, setFilters] = useState({ region: '', type: '', gear: '' });
  const events = usePublicEvents(filters);
  // Filter choices from what is listed (a visitor sees nothing else).
  const all = usePublicEvents({});
  const options = useMemo(() => {
    const list = all.data ?? [];
    const uniq = (values: string[]) => [...new Set(values.filter(Boolean))].sort();
    return {
      regions: uniq(list.flatMap((s) => [s.regionName ?? '', s.county ?? ''])),
      types: uniq(list.map((s) => s.eventTypeName)),
      gear: uniq(list.flatMap((s) => s.gearNeeded)),
    };
  }, [all.data]);
  const set = (key: keyof typeof filters) => (e: { target: { value: string } }) =>
    setFilters((f) => ({ ...f, [key]: e.target.value }));

  return (
    <div className="flex flex-col gap-10">
      <section aria-labelledby="landing-heading" className="flex flex-col gap-5">
        <h1
          id="landing-heading"
          className="readout-glow font-display text-3xl font-bold tracking-[0.06em] text-accent-text uppercase sm:text-4xl"
        >
          Radio volunteers for public events
        </h1>
        <p className="max-w-2xl text-lg">
          HamComms connects amateur radio operators with the foot races, bicycle rides, parades and
          emergency exercises that need communications volunteers. Operators find events and offer
          to work them; organizers plan stations, staffing and schedules in one place.
        </p>
        <div className="flex flex-wrap gap-3">
          <Link to="/request-invitation" className={`${linkKey} bg-accent text-on-accent`}>
            Request an invitation
          </Link>
          <Link to="/login" className={`${linkKey} key-face`}>
            Sign in
          </Link>
        </div>
      </section>

      <section aria-labelledby="join-heading" className="grid gap-4 sm:grid-cols-3">
        <h2 id="join-heading" className="label-caps sm:col-span-3">
          How to join
        </h2>
        {[
          [
            'Ask for an invitation',
            'Give your name, callsign and email. U.S. licences are checked against the FCC’s licence data, often within minutes.',
          ],
          [
            'Or be invited',
            'A member who knows you can invite you, or vouch for you when you ask.',
          ],
          [
            'Find events',
            'Search by distance, dates, type and the gear you have, and request the events you want to work.',
          ],
        ].map(([title, text]) => (
          <div key={title} className="lcd flex flex-col gap-2 p-4">
            <h3 className="font-display font-bold tracking-[0.04em] text-accent-text uppercase">
              {title}
            </h3>
            <p className="text-sm">{text}</p>
          </div>
        ))}
      </section>

      <section aria-labelledby="upcoming-heading" className="flex flex-col gap-4">
        <h2 id="upcoming-heading" className="label-caps">
          Upcoming events needing operators
        </h2>
        <p className="max-w-2xl text-sm text-text-soft">
          Members see each event’s name, place, stations and organizers. Here you see only what kind
          of event it is, roughly where and when, and what it needs.
        </p>
        <form aria-label="Filter upcoming events" className="grid max-w-3xl gap-4 sm:grid-cols-3">
          <Select
            label="Region"
            value={filters.region}
            onChange={set('region')}
            options={[
              { value: '', label: 'Anywhere' },
              ...options.regions.map((r) => ({ value: r, label: r })),
            ]}
          />
          <Select
            label="Type"
            value={filters.type}
            onChange={set('type')}
            options={[
              { value: '', label: 'Any type' },
              ...options.types.map((t) => ({ value: t, label: t })),
            ]}
          />
          <Select
            label="Gear needed"
            value={filters.gear}
            onChange={set('gear')}
            options={[
              { value: '', label: 'Any gear' },
              ...options.gear.map((g) => ({ value: g, label: g })),
            ]}
          />
        </form>
        {events.isPending ? (
          <LoadingState />
        ) : events.isError ? (
          <ErrorState message="Couldn't load the events." onRetry={() => void events.refetch()} />
        ) : events.data.length === 0 ? (
          <EmptyState title="No upcoming events listed">
            New events appear here as organizers publish them.
          </EmptyState>
        ) : (
          <ul aria-label="Upcoming events" className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {events.data.map((s) => (
              <PublicSummaryCard
                key={s.key}
                summary={s}
                action={
                  <Link
                    to="/request-invitation"
                    className="focus-ring mt-1 text-sm text-accent-text underline"
                  >
                    Request an invitation to volunteer{' '}
                    <span className="sr-only">
                      for this {s.eventTypeName.toLowerCase()} in {publicRegion(s)}
                    </span>
                  </Link>
                }
              />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
