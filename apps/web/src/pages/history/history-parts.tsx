import { ATTENDANCE_LABELS, type HistoryEntry } from '@hamcomms/shared';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { Panel } from '../../components/ui/index.ts';
import { formatOpenHours, formatEventDates } from '../../lib/format.ts';

/** A participation history, newest first (FR-14.2, FR-14.3). */
export function HistoryList({
  entries,
  actions,
}: {
  entries: HistoryEntry[];
  actions?: (entry: HistoryEntry) => ReactNode;
}) {
  return (
    <ul aria-label="Events worked" className="flex flex-col gap-2">
      {entries.map((e) => (
        <Panel key={e.id} variant="item" as="li">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex min-w-48 flex-1 flex-col gap-1">
              <p className="font-display font-bold tracking-[0.04em] uppercase">
                {e.eventId ? (
                  <Link
                    to={`/events/${e.eventId}`}
                    className="focus-ring text-accent-text underline-offset-4 hover:underline"
                  >
                    {e.eventName}
                  </Link>
                ) : (
                  e.eventName
                )}
              </p>
              <p className="font-readout text-sm">
                {formatEventDates(e.eventDate, e.eventDate)}
                {e.stationName && ` · ${e.stationName}`}
              </p>
              {e.startsAt && e.endsAt && e.timeZone && (
                <p className="font-readout text-sm text-text-soft">
                  {formatOpenHours(e.startsAt, e.endsAt, e.timeZone)}
                </p>
              )}
              {e.source === 'removed' && (
                <p className="text-sm text-text-soft">
                  {[e.eventTypeName, e.region].filter(Boolean).join(' · ')} · event since removed
                </p>
              )}
              {e.notes && <p className="text-sm text-text-soft">{e.notes}</p>}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="label-caps">
                {e.source === 'manual'
                  ? 'Added by an Administrator'
                  : e.source === 'self'
                    ? 'Self-reported'
                    : e.source === 'removed'
                      ? 'Worked'
                      : e.attendance
                        ? ATTENDANCE_LABELS[e.attendance]
                        : 'Assigned'}
              </span>
              {actions?.(e)}
            </div>
          </div>
        </Panel>
      ))}
    </ul>
  );
}
