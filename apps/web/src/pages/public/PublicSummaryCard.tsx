import type { PublicEventSummary } from '@hamcomms/shared';
import type { ReactNode } from 'react';
import { Panel } from '../../components/ui/index.ts';
import { monthLabel, publicRegion } from '../../lib/public-summary.ts';

/**
 * A public event summary (FR-20.2): what a visitor may know about an event,
 * and nothing more. `action` is the invitation to volunteer (FR-20.5).
 */
export function PublicSummaryCard({
  summary: s,
  action,
  as = 'li',
}: {
  summary: PublicEventSummary;
  action?: ReactNode;
  as?: 'li' | 'div';
}) {
  return (
    <Panel variant="item" as={as}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h3 className="font-display text-lg font-bold tracking-[0.04em] text-accent-text uppercase">
          {s.eventTypeName}
        </h3>
        {s.requestsOpen && (
          <span className="inline-flex items-center rounded-[2px] border border-accent-text px-2.5 py-1 font-readout text-sm text-accent-text uppercase">
            Requests open
          </span>
        )}
      </div>
      <p className="font-readout">
        {monthLabel(s.month)} · {s.days} {s.days === 1 ? 'day' : 'days'}
      </p>
      <p className="text-text-soft">{publicRegion(s) || 'Region not given'}</p>
      <p className="label-caps">
        {s.stationCount} {s.stationCount === 1 ? 'station' : 'stations'} · {s.positions}{' '}
        {s.positions === 1 ? 'position' : 'positions'}
        {s.positions > 0 && ` · ${s.openPositions} open`}
      </p>
      {s.gearNeeded.length > 0 && (
        <p className="text-sm text-text-soft">Gear needed: {s.gearNeeded.join(', ')}</p>
      )}
      {action}
    </Panel>
  );
}
