import { toKm, type DistanceUnit } from '@hamcomms/shared';
import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import {
  Button,
  DisplayField,
  EmptyState,
  ErrorState,
  LoadingState,
  Panel,
  Select,
} from '../../components/ui/index.ts';
import { useSession } from '../../lib/auth.ts';
import { usePlaceLookup, useEventTypes } from '../../lib/events.ts';
import { useGroups } from '../../lib/groups.ts';
import { useGearCategories, useProfile } from '../../lib/profile.ts';
import { useDistanceUnit, useEventSearch } from '../../lib/search.ts';
import { PageHeader } from '../PageHeader.tsx';
import { PlacePicker } from '../places/PlacePicker.tsx';
import { EventCard } from './event-parts.tsx';

const DISTANCES = [10, 25, 50, 100, 250];

/**
 * FR-19.3: an operator's starting view: their groups' events first, then
 * events open for requests, nearest first. Nothing is hidden, so members still
 * find the planned events they work or manage.
 */
const STARTING_VIEW = { near: 'home', sort: 'mine' };

/** The address's filters, or the starting view when there are none. */
function effectiveParams(params: URLSearchParams, operator: boolean) {
  if ([...params.keys()].length === 0 && operator) return new URLSearchParams(STARTING_VIEW);
  const p = new URLSearchParams(params);
  p.delete('view');
  p.delete('placeLabel');
  return p;
}

/**
 * Finding events (FR-19.1, FR-19.2): every event the member can see (FR-4.9),
 * filtered and sorted. The filters live in the address, so a search can be
 * shared or bookmarked.
 */
export function EventsPage() {
  const { data: user } = useSession();
  const operator = user?.kind === 'operator';
  const [params, setParams] = useSearchParams();
  const effective = useMemo(() => effectiveParams(params, operator), [params, operator]);
  const search = useEventSearch(effective);
  const unit = useDistanceUnit();
  const profile = useProfile();
  const hasHome = !!profile.data?.homeLocation;

  /** Changes one filter, keeping the others (starting from the starting view). */
  const set = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(effective);
    if (params.get('placeLabel')) next.set('placeLabel', params.get('placeLabel')!);
    for (const [key, value] of Object.entries(changes)) {
      if (value === null || value === '') next.delete(key);
      else next.set(key, value);
    }
    if ([...next.keys()].length === 0) next.set('view', 'all');
    setParams(next, { replace: true });
  };

  const events = search.data?.events ?? [];
  return (
    <>
      <PageHeader title="Events">
        {user?.kind === 'organizer'
          ? 'The events you are linked to.'
          : 'Find events to work: by distance, region, dates, type, group and gear.'}
      </PageHeader>
      {user?.isEventAdmin && (
        <p className="mb-6">
          <Link
            to="/events/new"
            className="focus-ring inline-flex h-11 items-center rounded bg-accent px-5 font-display text-sm font-bold tracking-[0.1em] text-on-accent uppercase"
          >
            New event
          </Link>
        </p>
      )}
      {operator && (
        <Filters
          params={effective}
          placeLabel={params.get('placeLabel')}
          unit={unit}
          hasHome={hasHome}
          set={set}
          reset={() => setParams(new URLSearchParams({ view: 'all' }), { replace: true })}
        />
      )}
      {operator && effective.get('near') === 'home' && !hasHome && profile.isSuccess && (
        <p className="mb-4 max-w-5xl text-sm text-text-soft">
          Add your home location in your{' '}
          <Link to="/profile" className="focus-ring text-accent-text underline">
            profile
          </Link>{' '}
          to see how far away events are.
        </p>
      )}
      {search.isPending ? (
        <LoadingState />
      ) : search.isError ? (
        <ErrorState message="Couldn't load the events." onRetry={() => void search.refetch()} />
      ) : events.length === 0 ? (
        <EmptyState title="No events found">
          {[...effective.keys()].length > 0
            ? 'Try fewer filters, or a longer distance.'
            : user?.isEventAdmin
              ? 'Create the first event to get started.'
              : 'Events will appear here.'}
        </EmptyState>
      ) : (
        <Panel as="div" className="max-w-5xl">
          <p role="status" className="label-caps">
            {events.length} {events.length === 1 ? 'event' : 'events'}
          </p>
          <ul aria-label="Events" className="grid gap-3 lg:grid-cols-2">
            {events.map((event) => (
              <EventCard key={event.id} event={event} unit={unit} />
            ))}
          </ul>
        </Panel>
      )}
    </>
  );
}

function Filters({
  params,
  placeLabel,
  unit,
  hasHome,
  set,
  reset,
}: {
  params: URLSearchParams;
  placeLabel: string | null;
  unit: DistanceUnit;
  hasHome: boolean;
  set: (changes: Record<string, string | null>) => void;
  reset: () => void;
}) {
  const types = useEventTypes();
  const groups = useGroups({ mine: true });
  const categories = useGearCategories();
  const lookup = usePlaceLookup();
  const [choosingPlace, setChoosingPlace] = useState(false);
  const near = params.get('near');
  const nearMode = !near ? '' : near === 'home' ? 'home' : 'place';
  const withinKm = Number(params.get('within') ?? 0);
  const withinValue = withinKm
    ? String(DISTANCES.find((d) => Math.abs(toKm(d, unit) - withinKm) < 1) ?? '')
    : '';
  const [region, setRegion] = useState(params.get('region') ?? '');
  const unitName = unit === 'mi' ? 'miles' : 'km';
  const check = (key: string, label: string) => (
    <label className="flex min-h-11 items-center gap-3">
      <input
        type="checkbox"
        className="focus-ring size-5 accent-[var(--ro-accent-fill)]"
        checked={params.get(key) === 'true'}
        onChange={(e) => set({ [key]: e.target.checked ? 'true' : null })}
      />
      {label}
    </label>
  );

  return (
    <Panel as="div" className="mb-6 max-w-5xl">
      <details open>
        <summary className="focus-ring label-caps cursor-pointer">Filters</summary>
        <form
          aria-label="Event filters"
          className="mt-4 flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            set({ region: region.trim() || null });
          }}
        >
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Select
              label="Near"
              value={nearMode}
              onChange={(e) => {
                const mode = e.target.value;
                if (mode === 'place') setChoosingPlace(true);
                else {
                  setChoosingPlace(false);
                  set({
                    near: mode || null,
                    placeLabel: null,
                    ...(mode
                      ? {}
                      : {
                          within: null,
                          sort: params.get('sort') === 'distance' ? null : params.get('sort'),
                        }),
                  });
                }
              }}
              options={[
                { value: '', label: 'Anywhere' },
                ...(hasHome ? [{ value: 'home', label: 'My home location' }] : []),
                { value: 'place', label: placeLabel ? `Near ${placeLabel}` : 'A place…' },
              ]}
            />
            <Select
              label={`Within (${unitName})`}
              value={withinValue}
              disabled={!near}
              onChange={(e) =>
                set({
                  within: e.target.value
                    ? String(Math.round(toKm(Number(e.target.value), unit)))
                    : null,
                })
              }
              options={[
                { value: '', label: 'Any distance' },
                ...DISTANCES.map((d) => ({ value: String(d), label: `${d} ${unitName}` })),
              ]}
            />
            <Select
              label="Type"
              value={params.get('types') ?? ''}
              onChange={(e) => set({ types: e.target.value })}
              options={[
                { value: '', label: 'Any type' },
                ...(types.data ?? []).map((t) => ({ value: t.id, label: t.name })),
              ]}
            />
            <Select
              label="Run by"
              value={params.get('groupId') ?? ''}
              onChange={(e) => set({ groupId: e.target.value })}
              options={[
                { value: '', label: 'Anyone' },
                ...(groups.data ?? []).map((g) => ({ value: g.id, label: g.name })),
              ]}
            />
            <DisplayField
              label="Region"
              hint="County, state or country code."
              value={region}
              onChange={(e) => setRegion(e.target.value)}
              onBlur={() => set({ region: region.trim() || null })}
            />
            <DisplayField
              label="From"
              type="date"
              value={params.get('from') ?? ''}
              onChange={(e) => set({ from: e.target.value })}
            />
            <DisplayField
              label="To"
              type="date"
              value={params.get('to') ?? ''}
              onChange={(e) => set({ to: e.target.value })}
            />
            <Select
              label="Gear needed"
              value={params.get('gear') ?? ''}
              onChange={(e) => set({ gear: e.target.value })}
              options={[
                { value: '', label: 'Any gear' },
                ...(categories.data ?? []).map((c) => ({ value: c.id, label: c.name })),
              ]}
            />
          </div>
          {choosingPlace && (
            <PlacePicker
              label="Place to search near"
              lookup={lookup}
              onChoose={(place) => {
                setChoosingPlace(false);
                set({
                  near: `${place.latitude.toFixed(4)},${place.longitude.toFixed(4)}`,
                  placeLabel: place.label.split(',')[0] ?? place.label,
                });
              }}
            />
          )}
          <div className="flex flex-wrap gap-x-6">
            {check('open', 'Open for requests')}
            {check('needsOperators', 'Still needs operators')}
            {check('myGear', 'Needs gear I have')}
          </div>
          <div className="flex flex-wrap items-end gap-4">
            <div className="w-56">
              <Select
                label="Sort by"
                value={params.get('sort') ?? 'date'}
                onChange={(e) => set({ sort: e.target.value === 'date' ? null : e.target.value })}
                options={[
                  { value: 'date', label: 'Date' },
                  ...(near ? [{ value: 'distance', label: 'Distance' }] : []),
                  { value: 'mine', label: 'My groups first' },
                ]}
              />
            </div>
            <Button type="submit" variant="secondary">
              Apply
            </Button>
            <Button variant="secondary" onClick={reset}>
              Show all events
            </Button>
          </div>
        </form>
      </details>
    </Panel>
  );
}
