import {
  hourlyCoverage,
  isOpenAt,
  type StaffedStation,
  type StaffingLevel,
} from '@hamcomms/shared';
import { StatusTag } from '../../components/ui/index.ts';
import { formatOpenHours, formatTime } from '../../lib/format.ts';
import {
  cover,
  gapText,
  LEVEL_WORDS,
  levelOf,
  onDutyNow,
  segmentsOf,
  stationLabel,
} from './coverage-utils.ts';

/**
 * Stations open their staffing panel when chosen: a pointer over one lights
 * it up (an outline and a brighter face), so it's clear it can be clicked.
 */
const STATION_HOVER =
  'cursor-pointer transition-[filter,outline-color] hover:outline-2 hover:outline-offset-1 hover:outline-accent-fill hover:brightness-125';

const HOUR = 3_600_000;

export interface Axis {
  start: number;
  end: number;
  hours: number;
}

const pct = (value: number, axis: Axis) => ((value - axis.start) / (axis.end - axis.start)) * 100;

/**
 * Operators on duty against needed, hour by hour (Style Guide §7.1). The
 * dashed outline is needed; the solid bar is on duty; the cursor's hour is
 * drawn in the "ok" color. Clicking an hour moves the time cursor to it; the
 * knob and step keys do the same from the keyboard.
 */
export function CoverageScope({
  stations,
  axis,
  cursor,
  timeZone,
  onPick,
}: {
  stations: StaffedStation[];
  axis: Axis;
  cursor: number;
  timeZone: string;
  /** Moves the time cursor to the start of the hour clicked. */
  onPick?: (time: number) => void;
}) {
  const hours = hourlyCoverage(stations.map(cover), axis.start, axis.hours);
  const peak = Math.max(1, ...hours.map((h) => h.needed));
  const W = 40;
  const H = 120;
  const width = axis.hours * W;
  const y = (n: number) => H - (n / peak) * (H - 8);
  const short = hours.filter((h) => h.onDuty < h.needed);
  const at = (h: { from: number }) => formatTime(new Date(h.from).toISOString(), timeZone);
  const summary =
    short.length === 0
      ? `Every hour is fully staffed, up to ${peak} operators at once.`
      : `${short.length} of ${hours.filter((h) => h.needed > 0).length} hours are short of operators, from ${at(short[0]!)}. The most needed at once is ${peak}.`;
  const cursorX = (pct(cursor, axis) / 100) * width;

  return (
    <div className="overflow-x-auto focus-ring" tabIndex={0} role="group" aria-label="Scope">
      <svg
        role="img"
        aria-label={`Scope: operators on duty against needed, per hour. ${summary}`}
        viewBox={`0 0 ${width} ${H + 20}`}
        className="h-40 w-full"
        style={{ minWidth: `${axis.hours * 28}px` }}
        preserveAspectRatio="none"
      >
        {hours.map((h, i) => {
          const x = i * W;
          const current = cursor >= h.from && cursor < h.from + HOUR;
          return (
            <g key={h.from}>
              {h.needed > 0 && (
                <rect
                  x={x + 2}
                  y={y(h.needed)}
                  width={W - 4}
                  height={H - y(h.needed)}
                  className="fill-none stroke-label"
                  strokeDasharray="3 3"
                  vectorEffect="non-scaling-stroke"
                />
              )}
              {h.onDuty > 0 && (
                <rect
                  x={x + 5}
                  y={y(h.onDuty)}
                  width={W - 10}
                  height={H - y(h.onDuty)}
                  className={current ? 'fill-ok' : 'fill-accent-fill'}
                />
              )}
              {i % 2 === 0 && (
                <text
                  x={x}
                  y={H + 15}
                  className="fill-label font-readout text-[11px]"
                  textAnchor={i === 0 ? 'start' : 'middle'}
                >
                  {at(h).slice(0, 2)}
                </text>
              )}
            </g>
          );
        })}
        <line
          x1={0}
          x2={width}
          y1={H}
          y2={H}
          className="stroke-accent-fill"
          vectorEffect="non-scaling-stroke"
        />
        <rect x={cursorX - 1} y={0} width={2} height={H} className="fill-ok" />
        {onPick &&
          hours.map((h, i) => (
            <rect
              key={`pick-${h.from}`}
              data-hour={h.from}
              x={i * W}
              y={0}
              width={W}
              height={H + 20}
              className="cursor-pointer fill-transparent hover:fill-ok/15"
              onClick={() => onPick(h.from)}
            >
              <title>{at(h)}</title>
            </rect>
          ))}
      </svg>
    </div>
  );
}

const FILLS: Record<StaffingLevel, string> = {
  staffed: 'bg-wf-full',
  short: 'bg-wf-short',
  unstaffed: 'bg-wf-empty',
};
const TEXT: Record<StaffingLevel, string> = {
  staffed: 'text-wf-full-text',
  short: 'text-wf-short-text',
  unstaffed: 'text-wf-empty-text',
};
const BORDERS: Record<StaffingLevel, string> = {
  staffed: 'border-ok',
  short: 'border-accent-fill',
  unstaffed: 'border-alert',
};
const segmentLevel = (onDuty: number, slots: number): StaffingLevel =>
  onDuty >= slots ? 'staffed' : onDuty === 0 ? 'unstaffed' : 'short';

/** "1/2", "GAP 14:00–22:00" or "UNSTAFFED": the bar's label after the times. */
function barWords(s: StaffedStation, timeZone: string) {
  const level = levelOf(s);
  const people = `${s.assignments.length} ${s.assignments.length === 1 ? 'op' : 'ops'}`;
  if (level === 'staffed') return ` · ${people}`;
  if (level === 'unstaffed') return ' · UNSTAFFED';
  return ` · ${people} · NEED ${gapText(s, timeZone)}`;
}

/**
 * One row per station, each bar running from opening to closing (Style Guide
 * §7.1). Inside the bar, each stretch is filled by how many are on duty then:
 * brightest when fully staffed, dim with no one. Bars are buttons that open
 * the station.
 */
export function StationWaterfall({
  stations,
  axis,
  cursor,
  timeZone,
  selectedId,
  onSelect,
}: {
  stations: StaffedStation[];
  axis: Axis;
  cursor: number;
  timeZone: string;
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  return (
    <ul aria-label="Waterfall: station open windows" className="flex flex-col gap-1">
      {stations.map((s) => {
        const level = levelOf(s);
        const open = Date.parse(s.opensAt);
        const close = Date.parse(s.closesAt);
        const left = pct(open, axis);
        const width = pct(close, axis) - left;
        // The label sits on the first stretch; its color follows that stretch.
        const first = segmentsOf(s)[0];
        const labelLevel = first ? segmentLevel(first.onDuty, s.slots) : level;
        return (
          <li key={s.id} className="grid grid-cols-[11rem_1fr] items-center gap-3">
            {/* A larger target for the pointer; the bar is the button for the keyboard. */}
            <span
              className="cursor-pointer truncate rounded-[2px] px-1 hover:bg-lcd hover:text-accent-text"
              onClick={() => onSelect(s.id)}
            >
              <span className="font-readout text-accent-text">
                {String(s.number).padStart(2, '0')}
              </span>{' '}
              {s.name}
            </span>
            <span className="relative block h-8 rounded-[2px] bg-track">
              <button
                type="button"
                aria-pressed={selectedId === s.id}
                onClick={() => onSelect(s.id)}
                className={`focus-ring ${STATION_HOVER} absolute top-1 bottom-1 overflow-hidden rounded-[2px] border text-left font-readout text-xs whitespace-nowrap ${BORDERS[level]} ${selectedId === s.id ? 'outline-2 outline-offset-1 outline-accent-fill' : ''}`}
                style={{ left: `${left}%`, width: `${width}%` }}
              >
                {segmentsOf(s).map((seg) => (
                  <span
                    key={seg.from}
                    aria-hidden="true"
                    className={`absolute top-0 bottom-0 ${FILLS[segmentLevel(seg.onDuty, s.slots)]}`}
                    style={{
                      left: `${((seg.from - open) / (close - open)) * 100}%`,
                      width: `${((seg.until - seg.from) / (close - open)) * 100}%`,
                    }}
                  />
                ))}
                {/* The label carries its own fill, so it stays readable over any stretch. */}
                <span
                  className={`relative ml-0.5 rounded-[2px] px-1.5 ${FILLS[labelLevel]} ${TEXT[labelLevel]}`}
                >
                  <span className="sr-only">{stationLabel(s)},</span>{' '}
                  {formatTime(s.opensAt, timeZone)}–{formatTime(s.closesAt, timeZone)}
                  {barWords(s, timeZone)}
                  {level === 'staffed' && (
                    <>
                      {' '}
                      <span className="sr-only">· staffed</span>
                    </>
                  )}
                </span>
              </button>
              <span
                aria-hidden="true"
                className="pointer-events-none absolute -top-0.5 -bottom-0.5 w-0.5 bg-ok"
                style={{ left: `${pct(cursor, axis)}%` }}
              />
            </span>
          </li>
        );
      })}
    </ul>
  );
}

/** Stations open at the cursor, with how many are on duty then (Style Guide §7.1 tuner row). */
export function OpenStationChips({
  stations,
  cursor,
  onSelect,
}: {
  stations: StaffedStation[];
  cursor: number;
  onSelect: (id: string) => void;
}) {
  const open = stations.filter((s) => isOpenAt(s, cursor));
  if (open.length === 0) return <p className="font-readout text-text-soft">No stations open.</p>;
  return (
    <ul aria-label="Stations open at the cursor" className="flex flex-wrap gap-2">
      {open.map((s) => {
        const onDuty = onDutyNow(s, cursor);
        const level = segmentLevel(onDuty, s.slots);
        return (
          <li key={s.id}>
            <button
              type="button"
              onClick={() => onSelect(s.id)}
              className={`focus-ring ${STATION_HOVER} rounded-[3px] border px-2 py-1 font-readout text-sm uppercase ${BORDERS[level]}`}
            >
              {String(s.number).padStart(2, '0')} {s.name} {onDuty}/{s.slots}{' '}
              <span className="sr-only">on duty, {LEVEL_WORDS[level]}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/** The same staffing as a table, for screen readers, keyboards and small screens (Style Guide §7.1). */
export function CoverageTable({
  stations,
  timeZone,
  onSelect,
}: {
  stations: StaffedStation[];
  timeZone: string;
  onSelect: (id: string) => void;
}) {
  return (
    <div
      className="overflow-x-auto focus-ring"
      tabIndex={0}
      role="group"
      aria-label="Stations, hours and staffing"
    >
      <table className="w-full border-collapse text-left">
        <caption className="sr-only">Stations, hours and staffing</caption>
        <thead>
          <tr className="border-b border-line">
            {['Station', 'Hours', 'Slots', 'Status', 'Still needed', 'Gear', ''].map((h) => (
              <th key={h} scope="col" className="label-caps p-3 font-normal">
                {h || <span className="sr-only">Actions</span>}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {stations.map((s) => {
            const level = levelOf(s);
            const shortGear = s.gearCoverage.filter((g) => g.offered < g.required);
            return (
              <tr key={s.id} className="border-b border-line-subtle hover:bg-lcd">
                <th scope="row" className="p-3 text-left font-normal">
                  {stationLabel(s)}
                </th>
                <td className="p-3 font-readout whitespace-nowrap">
                  {formatOpenHours(s.opensAt, s.closesAt, timeZone)}
                </td>
                <td className="p-3 font-readout">{s.slots}</td>
                <td className="p-3">
                  <StatusTag status={level} />
                </td>
                <td className="p-3 font-readout text-sm">{gapText(s, timeZone) || '—'}</td>
                <td className="p-3 text-sm">
                  {s.gearCoverage.length === 0
                    ? '—'
                    : shortGear.length === 0
                      ? 'Covered'
                      : `Short: ${shortGear.map((g) => g.categoryName).join(', ')}`}
                </td>
                <td className="p-3">
                  <button
                    type="button"
                    onClick={() => onSelect(s.id)}
                    className="focus-ring key-face h-11 px-3 font-display text-xs font-semibold tracking-[0.08em] uppercase"
                  >
                    Open <span className="sr-only">{stationLabel(s)}</span>
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** On narrow screens the waterfall becomes a stack of station cards (Style Guide §7.1). */
export function StationStack({
  stations,
  timeZone,
  selectedId,
  onSelect,
}: {
  stations: StaffedStation[];
  timeZone: string;
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  return (
    <ul aria-label="Stations" className="flex flex-col gap-2">
      {stations.map((s) => {
        const level = levelOf(s);
        const gaps = gapText(s, timeZone);
        return (
          <li key={s.id}>
            <button
              type="button"
              aria-pressed={selectedId === s.id}
              onClick={() => onSelect(s.id)}
              className={`focus-ring ${STATION_HOVER} flex w-full flex-col gap-2 rounded border border-l-4 bg-lcd p-3 text-left ${BORDERS[level]} ${selectedId === s.id ? 'outline-2 outline-offset-1 outline-accent-fill' : ''}`}
            >
              <span className="flex w-full flex-wrap items-center justify-between gap-2">
                <span className="font-display font-bold tracking-[0.04em] uppercase">
                  {stationLabel(s)}
                </span>
                <StatusTag status={level} />
              </span>
              <span className="font-readout text-sm">
                {formatOpenHours(s.opensAt, s.closesAt, timeZone)}
              </span>
              <span className="text-sm">
                {s.assignments.length} assigned · {s.slots} {s.slots === 1 ? 'slot' : 'slots'}
                {gaps && <span className="block font-readout">Still needed: {gaps}</span>}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
