import type { EventSchedule } from '@hamcomms/shared';
import { HelperDetails, NotOnHamComms } from './event-parts.tsx';
import { useState, type ReactNode } from 'react';
import {
  Button,
  ErrorState,
  FormMessage,
  LoadingState,
  Panel,
  Select,
} from '../../components/ui/index.ts';
import { formatOpenHours, formatEventDates, timeZoneAbbreviation } from '../../lib/format.ts';
import { useSchedule } from '../../lib/schedule.ts';
import { useCurrentEvent } from './event-context.ts';
import {
  frequencyLabel,
  frequencyLine,
  hours,
  scheduleGaps,
  stationTitle,
} from './schedule-text.ts';

const th = 'label-caps border-b border-line p-2 text-left font-normal';
const td = 'border-b border-line-subtle p-2 align-top';

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Panel heading={title} className="break-inside-avoid">
      {children}
    </Panel>
  );
}

/** A table that scrolls sideways on small screens but prints in full. */
function Table({
  caption,
  head,
  children,
}: {
  caption: string;
  head: string[];
  children: ReactNode;
}) {
  return (
    <div
      className="overflow-x-auto print:overflow-visible focus-ring"
      tabIndex={0}
      role="group"
      aria-label={caption}
    >
      <table className="w-full border-collapse text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            {head.map((h) => (
              <th key={h} scope="col" className={th}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

const defaultPaper = () => (/^en-(US|CA)\b/.test(navigator.language) ? 'LETTER' : 'A4');

/**
 * The event schedule (FR-12.1–12.7): on screen, printed (Letter or A4, no
 * navigation), as a PDF made in the browser, or as CSV from the server.
 */
export function SchedulePage() {
  const event = useCurrentEvent();
  const schedule = useSchedule(event.id);
  const [paper, setPaper] = useState<'LETTER' | 'A4'>(defaultPaper);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [making, setMaking] = useState(false);

  if (schedule.isPending) return <LoadingState />;
  if (schedule.isError)
    return (
      <ErrorState message="Couldn't load the schedule." onRetry={() => void schedule.refetch()} />
    );
  const data = schedule.data;

  const downloadPdf = async () => {
    setPdfError(null);
    setMaking(true);
    try {
      // The PDF library is large, so it loads only when someone asks for a PDF (TR-2.12).
      const { schedulePdf } = await import('./schedule-pdf.tsx');
      const blob = await schedulePdf(data, paper);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${data.event.name.replace(/[^\w]+/g, '-').toLowerCase()}-schedule.pdf`;
      link.click();
      URL.revokeObjectURL(url);
    } catch {
      setPdfError('The PDF could not be made. Try printing to PDF instead.');
    } finally {
      setMaking(false);
    }
  };

  return (
    <div className="flex max-w-5xl flex-col gap-6 print:max-w-none">
      <div className="flex flex-wrap items-end gap-3 print:hidden">
        <Button onClick={() => window.print()}>Print</Button>
        <Select
          label="PDF paper"
          value={paper}
          onChange={(e) => setPaper(e.target.value as 'LETTER' | 'A4')}
          options={[
            { value: 'LETTER', label: 'Letter' },
            { value: 'A4', label: 'A4' },
          ]}
          className="h-11"
        />
        <Button variant="secondary" disabled={making} onClick={() => void downloadPdf()}>
          {making ? 'Making PDF…' : 'Download PDF'}
        </Button>
        <a
          href={`/api/v1/events/${event.id}/schedule.csv`}
          download
          className="focus-ring inline-flex h-11 items-center rounded border border-accent-text px-5 font-display text-sm tracking-[0.1em] text-accent-text uppercase"
        >
          Download CSV
        </a>
      </div>
      {pdfError && <FormMessage tone="error">{pdfError}</FormMessage>}
      <ScheduleView schedule={data} />
    </div>
  );
}

/** The schedule itself; also what prints. */
export function ScheduleView({ schedule: data }: { schedule: EventSchedule }) {
  const tz = data.event.timeZone;
  const zone = timeZoneAbbreviation(tz, data.event.startDate);
  return (
    <article aria-label="Event schedule" className="flex flex-col gap-6 print:gap-4">
      <dl className="grid gap-x-6 gap-y-1 sm:grid-cols-[10rem_1fr]">
        <dt className="label-caps">Dates</dt>
        <dd>{formatEventDates(data.event.startDate, data.event.endDate)}</dd>
        {data.event.venue && (
          <>
            <dt className="label-caps">Venue</dt>
            <dd>{data.event.venue}</dd>
          </>
        )}
        <dt className="label-caps">Tracking method</dt>
        <dd>{data.event.trackingMethod ?? 'Not set'}</dd>
        <dt className="label-caps">Times</dt>
        <dd>Event time ({zone})</dd>
      </dl>

      <Block title="Contacts">
        <Table caption="Event contacts and Coordinators" head={['Name', 'Role', 'Phone', 'Email']}>
          {data.contacts.map((c) => (
            <tr key={c.id}>
              <td className={td}>{c.name}</td>
              <td className={td}>{c.notes ?? 'Event organizer'}</td>
              <td className={td}>{c.phone}</td>
              <td className={`${td} break-all`}>{c.email}</td>
            </tr>
          ))}
          {data.coordinators.map((c) => (
            <tr key={c.id}>
              <td className={td}>
                {c.fullName} {c.callsign && <span className="font-readout">{c.callsign}</span>}
              </td>
              <td className={td}>Event Coordinator</td>
              <td className={td}>{c.mobilePhone}</td>
              <td className={`${td} break-all`}>{c.email}</td>
            </tr>
          ))}
        </Table>
      </Block>

      {data.frequencies.length > 0 && (
        <Block title="Frequencies">
          <Table caption="Frequencies" head={['Use', 'Frequency and settings', 'Notes']}>
            {data.frequencies.map((f) => (
              <tr key={f.id}>
                <td className={td}>{frequencyLabel(f)}</td>
                <td className={`${td} font-readout`}>{frequencyLine(f)}</td>
                <td className={td}>{f.notes}</td>
              </tr>
            ))}
          </Table>
        </Block>
      )}

      <Block title="Stations">
        <div className="flex flex-col gap-3">
          {data.stations.map((s) => {
            const gaps = scheduleGaps(s, tz);
            return (
              <section key={s.id} aria-label={stationTitle(s)} className="break-inside-avoid">
                <Panel variant="item" as="div" className="gap-2">
                  <h3 className="font-display text-base font-bold tracking-[0.04em] uppercase">
                    {stationTitle(s)}
                    {s.isNetControl && <span className="label-caps ml-2">Net Control</span>}
                  </h3>
                  <p className="font-readout text-sm">
                    {formatOpenHours(s.opensAt, s.closesAt, tz)}
                    {s.location && <span className="font-sans"> · {s.location}</span>}
                  </p>
                  {s.notes && <p className="text-sm whitespace-pre-line">{s.notes}</p>}
                  {s.operators.length > 0 && (
                    <Table
                      caption={`Operators at ${s.name}`}
                      head={['Operator', 'Callsign', 'Hours', 'Phone', 'Email']}
                    >
                      {s.operators.map((o) => (
                        <tr key={(o.userId ?? o.helper?.id) + o.startsAt}>
                          <td className={td}>
                            {o.fullName}
                            {o.helper && (
                              <>
                                {' '}
                                <NotOnHamComms />
                              </>
                            )}
                            <HelperDetails helper={o.helper} />
                          </td>
                          <td className={`${td} font-readout`}>{o.callsign}</td>
                          <td className={`${td} font-readout whitespace-nowrap`}>
                            {hours(o.startsAt, o.endsAt, tz)}
                          </td>
                          <td className={`${td} whitespace-nowrap`}>{o.phone}</td>
                          <td className={`${td} break-all`}>{o.email}</td>
                        </tr>
                      ))}
                    </Table>
                  )}
                  {gaps.length > 0 && (
                    <p className="text-sm">
                      <span className="label-caps">Not staffed:</span>{' '}
                      {gaps
                        .map((g) => `${g.text}${s.slots > 1 ? ` (${g.missing} short)` : ''}`)
                        .join(', ')}
                    </p>
                  )}
                </Panel>
              </section>
            );
          })}
        </div>
      </Block>

      {data.stations.some((s) => s.gear && s.gear.length > 0) && (
        <Block title="Gear summary">
          <Table
            caption="Required gear by station"
            head={['Station', 'Gear', 'Required', 'Offered', 'Shortfall']}
          >
            {data.stations.flatMap((s) =>
              (s.gear ?? []).map((g) => (
                <tr key={s.id + g.categoryId}>
                  <td className={td}>{stationTitle(s)}</td>
                  <td className={td}>{g.categoryName}</td>
                  <td className={`${td} font-readout`}>{g.required}</td>
                  <td className={`${td} font-readout`}>{g.offered}</td>
                  <td className={td}>
                    {g.offered < g.required ? `Short ${g.required - g.offered}` : ''}
                  </td>
                </tr>
              )),
            )}
          </Table>
        </Block>
      )}

      <p className="text-xs text-text-soft">
        Contact details are shown as each person chose to share them. Printed{' '}
        {new Date(data.generatedAt).toLocaleString()}.
      </p>
    </article>
  );
}
