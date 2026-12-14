import type { ReportSummary } from '@raceorg/shared';
import { Link } from 'react-router';
import { formatRaceDates } from '../../lib/format.ts';

/** One report in a list: race, station, author, date and the start of the text. */
export function ReportCard({
  report: r,
  showRace = true,
}: {
  report: ReportSummary;
  showRace?: boolean;
}) {
  const title = r.station ? r.station.label : 'Race report';
  return (
    <li className="lcd flex flex-col gap-1.5 p-4">
      <Link
        to={`/reports/${r.id}`}
        className="focus-ring font-display text-lg font-bold tracking-[0.04em] text-accent-text uppercase underline-offset-4 hover:underline"
      >
        {showRace ? `${r.race.name}: ${title}` : title}
      </Link>
      <p className="font-readout text-sm text-label">
        {formatRaceDates(r.race.startDate, r.race.startDate)} ·{' '}
        {r.author
          ? `${r.author.fullName}${r.author.callsign ? ` ${r.author.callsign}` : ''}`
          : 'Former member'}
        {r.attachmentCount > 0 &&
          ` · ${r.attachmentCount} ${r.attachmentCount === 1 ? 'attachment' : 'attachments'}`}
      </p>
      {r.excerpt && <p className="text-text-soft">{r.excerpt}</p>}
    </li>
  );
}
