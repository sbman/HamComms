import {
  coverageAxis,
  isOpenAt,
  utcToZoned,
  zonedToUtc,
  type StaffedStation,
} from '@hamcomms/shared';
import { useState } from 'react';
import { EmptyState, ErrorState, LoadingState, VfoKnob } from '../../components/ui/index.ts';
import { formatDay, formatEventDates, formatTime } from '../../lib/format.ts';
import { useStaffing } from '../../lib/staffing.ts';
import {
  CoverageScope,
  CoverageTable,
  OpenStationChips,
  StationStack,
  StationWaterfall,
  type Axis,
} from './coverage-parts.tsx';
import { coveredShare, levelOf, onDutyNow } from './coverage-utils.ts';
import { useCurrentEvent } from './event-context.ts';
import { StationStaffing } from './StationStaffing.tsx';

const STEP = 15 * 60_000;
const DAY = 86_400_000;

const stepKey =
  'focus-ring key-face h-11 min-w-0 px-1 font-display text-xs font-semibold tracking-[0.06em] whitespace-nowrap uppercase';

/** The first opening, rounded down to the hour in event time. */
function alignedStart(stations: StaffedStation[], timeZone: string) {
  const first = stations.map((s) => s.opensAt).sort()[0]!;
  return zonedToUtc(`${utcToZoned(first, timeZone).slice(0, 13)}:00`, timeZone).getTime();
}

/** "T-195D", "EVENT DAY" or "DONE", from the first opening. */
function countdown(stations: StaffedStation[], now = Date.now()) {
  const first = Math.min(...stations.map((s) => Date.parse(s.opensAt)));
  const last = Math.max(...stations.map((s) => Date.parse(s.closesAt)));
  if (now > last) return 'DONE';
  if (now >= first) return 'EVENT DAY';
  return `T-${Math.ceil((first - now) / DAY)}D`;
}

/**
 * The coordinator coverage screen (Style Guide §7.1, FR-11.1–11.3): turn the
 * VFO knob to move a time cursor through event day; the scope, waterfall and
 * open-station chips follow it. Selecting a station opens its staffing.
 */
export function CoveragePage() {
  const event = useCurrentEvent();
  const staffing = useStaffing(event.id);
  const [cursorStep, setCursorStep] = useState<number | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [asTable, setAsTable] = useState(false);
  const [now] = useState(() => Date.now());

  if (staffing.isPending) return <LoadingState />;
  if (staffing.isError)
    return (
      <ErrorState message="Couldn't load the staffing." onRetry={() => void staffing.refetch()} />
    );

  const { stations, canManage } = staffing.data;
  if (stations.length === 0)
    return (
      <EmptyState title="No stations yet">
        Add stations to the event, then staff them here.
      </EmptyState>
    );

  const tz = event.timeZone;
  const axis: Axis = coverageAxis(stations, alignedStart(stations, tz));
  const maxStep = Math.round((axis.end - axis.start) / STEP);
  const firstOpen = Math.min(...stations.map((s) => Date.parse(s.opensAt)));
  const defaultStep = Math.round(
    ((now > axis.start && now < axis.end ? now : firstOpen) - axis.start) / STEP,
  );
  const step = cursorStep ?? defaultStep;
  const cursor = axis.start + step * STEP;
  const open = stations.filter((s) => isOpenAt(s, cursor));
  const onDuty = open.reduce((n, s) => n + onDutyNow(s, cursor), 0);
  const needed = open.reduce((n, s) => n + s.slots, 0);
  const staffed = stations.filter((s) => levelOf(s) === 'staffed').length;
  const covered = Math.floor(coveredShare(stations) * 100);
  const multiDay = event.startDate !== event.endDate;
  const cursorIso = new Date(cursor).toISOString();
  const cursorText = (at: number) => {
    const iso = new Date(at).toISOString();
    const o = stations.filter((s) => isOpenAt(s, at));
    return `${multiDay ? `${formatDay(iso, tz)} ` : ''}${formatTime(iso, tz)}, ${o.reduce((n, s) => n + onDutyNow(s, at), 0)} of ${o.reduce((n, s) => n + s.slots, 0)} on duty, ${o.length} stations open`;
  };
  const selected = stations.find((s) => s.id === selectedId) ?? null;
  const setStep = (v: number) => setCursorStep(Math.min(maxStep, Math.max(0, v)));

  return (
    <div className="flex max-w-6xl flex-col gap-6">
      <div className="rounded-[14px] bg-bezel p-2">
        <div className="flex flex-col rounded-md border border-line bg-screen">
          <header className="flex flex-col gap-1 border-b border-line p-4">
            <h2 className="font-display text-xl font-bold tracking-[0.06em] text-accent-text uppercase">
              {event.name} · Coverage
            </h2>
            <p className="font-readout text-sm text-label uppercase">
              {formatEventDates(event.startDate, event.endDate)}
              {event.trackingMethod && ` · ${event.trackingMethod}`} · {countdown(stations, now)} ·{' '}
              {staffed} of {stations.length} stations fully staffed · {covered}% of hours covered
            </p>
          </header>

          <div className="flex flex-col gap-4 bg-lcd p-4 md:flex-row md:items-center md:justify-between">
            <div className="flex flex-col gap-3">
              <p className="label-caps">
                Time cursor<span className="hidden md:inline"> · turn the knob</span>
              </p>
              <div className="flex flex-wrap items-end gap-x-6 gap-y-2">
                <p className="readout-glow font-readout text-5xl leading-none text-accent-text">
                  {multiDay && <span className="mr-2 text-lg">{formatDay(cursorIso, tz)}</span>}
                  {formatTime(cursorIso, tz)}
                </p>
                <p className="font-readout">
                  <span className="text-label">ON DUTY</span>{' '}
                  <span className="text-xl">
                    {onDuty} / {needed}
                  </span>
                </p>
                <p className="font-readout">
                  <span className="text-label">OPEN</span>{' '}
                  <span className="text-xl">{open.length}</span>
                </p>
              </div>
              <OpenStationChips stations={stations} cursor={cursor} onSelect={setSelectedId} />
            </div>
            <div className="hidden md:block">
              <VfoKnob
                label="Time cursor"
                value={step}
                onChange={setStep}
                max={maxStep}
                size={132}
                valueText={(v) => cursorText(axis.start + v * STEP)}
              />
            </div>
            {/* Narrow screens: step buttons instead of the knob (Style Guide §7.1). */}
            <div className="grid grid-cols-4 gap-1.5 md:hidden">
              <button type="button" className={stepKey} onClick={() => setStep(step - 4)}>
                <span aria-hidden="true">◀◀ </span>−1H{' '}
                <span className="sr-only">(one hour earlier)</span>
              </button>
              <button type="button" className={stepKey} onClick={() => setStep(step - 1)}>
                <span aria-hidden="true">◀ </span>−15M{' '}
                <span className="sr-only">(15 minutes earlier)</span>
              </button>
              <button type="button" className={stepKey} onClick={() => setStep(step + 1)}>
                +15M <span className="sr-only">(15 minutes later)</span>
                <span aria-hidden="true"> ▶</span>
              </button>
              <button type="button" className={stepKey} onClick={() => setStep(step + 4)}>
                +1H <span className="sr-only">(one hour later)</span>
                <span aria-hidden="true"> ▶▶</span>
              </button>
            </div>
          </div>

          <section aria-labelledby="scope-heading" className="flex flex-col gap-2 p-4">
            <div className="flex flex-wrap justify-between gap-2">
              <h3 id="scope-heading" className="label-caps">
                Scope · operators on duty vs needed
              </h3>
              <p aria-hidden="true" className="label-caps">
                ■ On duty ▢ Needed
              </p>
            </div>
            <p className="text-sm text-text-soft">Click an hour to move the time cursor there.</p>
            <CoverageScope
              stations={stations}
              axis={axis}
              cursor={cursor}
              timeZone={tz}
              onPick={(time) => setStep(Math.round((time - axis.start) / STEP))}
            />
          </section>

          <section aria-labelledby="waterfall-heading" className="flex flex-col gap-3 p-4 pt-0">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 id="waterfall-heading" className="label-caps">
                {asTable ? 'Stations' : 'Waterfall · station open windows'}
              </h3>
              <p className="w-full text-sm text-text-soft md:order-last">
                {event.permissions.manage
                  ? 'Choose a station to see who’s on duty and assign people, yourself included.'
                  : 'Choose a station to see who’s on duty.'}
              </p>
              <button
                type="button"
                aria-pressed={asTable}
                onClick={() => setAsTable(!asTable)}
                className="focus-ring key-face h-11 px-3 font-display text-xs font-semibold tracking-[0.08em] uppercase"
              >
                Show as table
              </button>
            </div>
            {asTable ? (
              <CoverageTable stations={stations} timeZone={tz} onSelect={setSelectedId} />
            ) : (
              <>
                <div className="hidden md:block">
                  <StationWaterfall
                    stations={stations}
                    axis={axis}
                    cursor={cursor}
                    timeZone={tz}
                    selectedId={selectedId}
                    onSelect={setSelectedId}
                  />
                  <p className="label-caps mt-2 text-right">Brighter = more operators on duty</p>
                </div>
                <div className="md:hidden">
                  <StationStack
                    stations={stations}
                    timeZone={tz}
                    selectedId={selectedId}
                    onSelect={setSelectedId}
                  />
                </div>
              </>
            )}
          </section>
        </div>
      </div>

      {selected && (
        <StationStaffing
          key={selected.id}
          eventId={event.id}
          station={selected}
          stations={stations}
          timeZone={tz}
          canManage={canManage}
          onClose={() => setSelectedId(null)}
        />
      )}
    </div>
  );
}
