import { hourlyCoverage, isOpenAt, type StaffedStation, type StaffingLevel } from '@raceorg/shared';
import { SlotMeter, StatusTag } from '../../components/ui/index.ts';
import { formatOpenHours, formatTime } from '../../lib/format.ts';
import { LEVEL_WORDS, levelOf, stationLabel } from './coverage-utils.ts';

const HOUR = 3_600_000;

export interface Axis {
  start: number;
  end: number;
  hours: number;
}

const pct = (value: number, axis: Axis) => ((value - axis.start) / (axis.end - axis.start)) * 100;

const windows = (stations: StaffedStation[]) =>
  stations.map((s) => ({ ...s, filled: s.assignments.length }));

/**
 * Operators on duty against needed, hour by hour (Style Guide §7.1). The
 * dashed outline is needed; the solid bar is on duty; the cursor's hour is
 * drawn in the "ok" color.
 */
export function CoverageScope({
  stations,
  axis,
  cursor,
  timeZone,
}: {
  stations: StaffedStation[];
  axis: Axis;
  cursor: number;
  timeZone: string;
}) {
  const hours = hourlyCoverage(windows(stations), axis.start, axis.hours);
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
    <div className="overflow-x-auto">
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
      </svg>
    </div>
  );
}

const BAR_STYLES: Record<StaffingLevel, string> = {
  staffed: 'bg-wf-full text-wf-full-text border-ok',
  short: 'bg-wf-short text-wf-short-text border-accent-fill',
  unstaffed: 'bg-wf-empty text-wf-empty-text border-alert',
};
const BAR_WORDS: Record<StaffingLevel, (missing: number) => string> = {
  staffed: () => '',
  short: (missing) => ` · SHORT ${missing}`,
  unstaffed: () => ' · UNSTAFFED',
};

/**
 * One row per station, each bar running from opening to closing; brightness
 * shows staffing (Style Guide §7.1). Bars are buttons that open the station.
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
        const left = pct(Date.parse(s.opensAt), axis);
        const width = pct(Date.parse(s.closesAt), axis) - left;
        return (
          <li key={s.id} className="grid grid-cols-[11rem_1fr] items-center gap-3">
            <span className="truncate">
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
                className={`focus-ring absolute top-1 bottom-1 overflow-hidden rounded-[2px] border px-2 text-left font-readout text-xs whitespace-nowrap ${BAR_STYLES[level]} ${selectedId === s.id ? 'outline-2 outline-offset-1 outline-accent-fill' : ''}`}
                style={{ left: `${left}%`, width: `${width}%` }}
              >
                <span className="sr-only">{stationLabel(s)},</span>{' '}
                {formatTime(s.opensAt, timeZone)}–{formatTime(s.closesAt, timeZone)} ·{' '}
                {s.assignments.length}/{s.slots}
                {BAR_WORDS[level](s.slots - s.assignments.length)}
                {level === 'staffed' && (
                  <>
                    {' '}
                    <span className="sr-only">· staffed</span>
                  </>
                )}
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

const CHIP_BORDERS: Record<StaffingLevel, string> = {
  staffed: 'border-ok',
  short: 'border-accent-fill',
  unstaffed: 'border-alert',
};

/** Stations open at the cursor, as chips that open the station (Style Guide §7.1 tuner row). */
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
      {open.map((s) => (
        <li key={s.id}>
          <button
            type="button"
            onClick={() => onSelect(s.id)}
            className={`focus-ring rounded-[3px] border px-2 py-1 font-readout text-sm uppercase ${CHIP_BORDERS[levelOf(s)]}`}
          >
            {String(s.number).padStart(2, '0')} {s.name} {s.assignments.length}/{s.slots}{' '}
            <span className="sr-only">{LEVEL_WORDS[levelOf(s)]}</span>
          </button>
        </li>
      ))}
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
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-left">
        <caption className="sr-only">Stations, hours and staffing</caption>
        <thead>
          <tr className="border-b border-line">
            {['Station', 'Hours', 'Filled', 'Status', 'Gear', ''].map((h) => (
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
              <tr key={s.id} className="border-b border-line-subtle">
                <th scope="row" className="p-3 text-left font-normal">
                  {stationLabel(s)}
                </th>
                <td className="p-3 font-readout whitespace-nowrap">
                  {formatOpenHours(s.opensAt, s.closesAt, timeZone)}
                </td>
                <td className="p-3 font-readout">
                  {s.assignments.length} / {s.slots}
                </td>
                <td className="p-3">
                  <StatusTag status={level} missing={s.slots - s.assignments.length} />
                </td>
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
        return (
          <li key={s.id}>
            <button
              type="button"
              aria-pressed={selectedId === s.id}
              onClick={() => onSelect(s.id)}
              className={`focus-ring flex w-full flex-col gap-2 rounded border border-l-4 bg-lcd p-3 text-left ${CHIP_BORDERS[level]}`}
            >
              <span className="flex w-full flex-wrap items-center justify-between gap-2">
                <span className="font-display font-bold tracking-[0.04em] uppercase">
                  {stationLabel(s)}
                </span>
                <StatusTag status={level} missing={s.slots - s.assignments.length} />
              </span>
              <span className="font-readout text-sm">
                {formatOpenHours(s.opensAt, s.closesAt, timeZone)}
              </span>
              <SlotMeter filled={s.assignments.length} needed={s.slots} />
            </button>
          </li>
        );
      })}
    </ul>
  );
}
