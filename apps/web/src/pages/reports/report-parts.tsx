import type { ReportSummary } from '@hamcomms/shared';
import { Link } from 'react-router';
import { Panel } from '../../components/ui/index.ts';
import { formatEventDates } from '../../lib/format.ts';

/** One report in a list: event, station, author, date and the start of the text. */
export function ReportCard({
  report: r,
  showEvent = true,
}: {
  report: ReportSummary;
  showEvent?: boolean;
}) {
  const title = r.station ? r.station.label : 'Event report';
  return (
    <Panel variant="item" as="li">
      <Link
        to={`/reports/${r.id}`}
        className="focus-ring font-display text-lg font-bold tracking-[0.04em] text-accent-text uppercase underline-offset-4 hover:underline"
      >
        {showEvent ? `${r.event.name}: ${title}` : title}
      </Link>
      <p className="font-readout text-sm text-label">
        {formatEventDates(r.event.startDate, r.event.startDate)} ·{' '}
        {r.author
          ? `${r.author.fullName}${r.author.callsign ? ` ${r.author.callsign}` : ''}`
          : 'Former member'}
        {r.attachmentCount > 0 &&
          ` · ${r.attachmentCount} ${r.attachmentCount === 1 ? 'attachment' : 'attachments'}`}
      </p>
      {r.excerpt && <p className="text-text-soft">{r.excerpt}</p>}
    </Panel>
  );
}
