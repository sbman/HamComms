/* eslint-disable react-refresh/only-export-components -- loaded on demand to make a PDF file; not a screen, so fast refresh doesn't apply. */
import { Document, Page, pdf, StyleSheet, Text, View } from '@react-pdf/renderer';
import type { EventSchedule } from '@hamcomms/shared';
import { formatOpenHours, formatEventDates, timeZoneAbbreviation } from '../../lib/format.ts';
import {
  frequencyLabel,
  frequencyLine,
  hours,
  scheduleGaps,
  stationTitle,
} from './schedule-text.ts';

// Black on white, built-in Helvetica: nothing to download, prints anywhere (FR-12.6, TR-8.2).
const styles = StyleSheet.create({
  page: { padding: 34, fontFamily: 'Helvetica', fontSize: 9, color: '#000000' },
  title: { fontSize: 18, fontFamily: 'Helvetica-Bold', marginBottom: 4 },
  meta: { marginBottom: 2 },
  h2: { fontSize: 12, fontFamily: 'Helvetica-Bold', marginTop: 12, marginBottom: 4 },
  h3: { fontSize: 10, fontFamily: 'Helvetica-Bold', marginTop: 8 },
  row: { flexDirection: 'row', borderBottomWidth: 0.5, borderColor: '#999999', paddingVertical: 2 },
  head: { fontFamily: 'Helvetica-Bold' },
  muted: { color: '#333333' },
  footer: { position: 'absolute', bottom: 18, left: 34, right: 34, fontSize: 7, color: '#333333' },
});

function Row({
  cells,
  widths,
  head,
}: {
  cells: (string | null | undefined)[];
  widths: number[];
  head?: boolean;
}) {
  return (
    <View style={styles.row} wrap={false}>
      {cells.map((c, i) => (
        <Text
          key={i}
          style={[{ width: `${widths[i]}%`, paddingRight: 4 }, head ? styles.head : {}]}
        >
          {c ?? ''}
        </Text>
      ))}
    </View>
  );
}

function ScheduleDocument({ data, size }: { data: EventSchedule; size: 'LETTER' | 'A4' }) {
  const tz = data.event.timeZone;
  const people = [32, 14, 14, 16, 24];
  return (
    <Document title={`${data.event.name} schedule`} author="HamComms">
      <Page size={size} style={styles.page}>
        <Text style={styles.title}>{data.event.name}</Text>
        <Text style={styles.meta}>
          {formatEventDates(data.event.startDate, data.event.endDate)} · times in event time (
          {timeZoneAbbreviation(tz, data.event.startDate)})
        </Text>
        {data.event.venue && <Text style={styles.meta}>Venue: {data.event.venue}</Text>}
        <Text style={styles.meta}>Tracking method: {data.event.trackingMethod ?? 'Not set'}</Text>

        <Text style={styles.h2}>Contacts</Text>
        <Row head cells={['Name', 'Role', 'Phone', 'Email']} widths={[30, 22, 20, 28]} />
        {data.contacts.map((c) => (
          <Row
            key={c.id}
            cells={[c.name, c.notes ?? 'Event organizer', c.phone, c.email]}
            widths={[30, 22, 20, 28]}
          />
        ))}
        {data.coordinators.map((c) => (
          <Row
            key={c.id}
            cells={[
              `${c.fullName}${c.callsign ? ` ${c.callsign}` : ''}`,
              'Event Coordinator',
              c.mobilePhone,
              c.email,
            ]}
            widths={[30, 22, 20, 28]}
          />
        ))}

        {data.frequencies.length > 0 && (
          <>
            <Text style={styles.h2}>Frequencies</Text>
            {data.frequencies.map((f) => (
              <Row
                key={f.id}
                cells={[frequencyLabel(f), frequencyLine(f), f.notes]}
                widths={[30, 40, 30]}
              />
            ))}
          </>
        )}

        <Text style={styles.h2}>Stations</Text>
        {data.stations.map((s) => {
          const gaps = scheduleGaps(s, tz);
          return (
            <View key={s.id} wrap={false}>
              <Text style={styles.h3}>
                {stationTitle(s)}
                {s.isNetControl ? ' (Net Control)' : ''}
              </Text>
              <Text style={styles.muted}>
                {formatOpenHours(s.opensAt, s.closesAt, tz)}
                {s.location ? ` · ${s.location}` : ''}
              </Text>
              {s.notes && <Text style={styles.muted}>{s.notes}</Text>}
              {s.operators.length > 0 && (
                <Row
                  head
                  cells={['Operator', 'Callsign', 'Hours', 'Phone', 'Email']}
                  widths={people}
                />
              )}
              {s.operators.map((o) => (
                <Row
                  key={(o.userId ?? o.helper?.id) + o.startsAt}
                  cells={[
                    o.helper ? `${o.fullName} (not on HamComms)` : o.fullName,
                    o.callsign,
                    hours(o.startsAt, o.endsAt, tz),
                    o.phone,
                    o.email,
                  ]}
                  widths={people}
                />
              ))}
              {gaps.length > 0 && <Text>Not staffed: {gaps.map((g) => g.text).join(', ')}</Text>}
            </View>
          );
        })}

        <Text
          style={styles.footer}
          fixed
          render={({ pageNumber, totalPages }) =>
            `${data.event.name} schedule · contact details as each person chose to share them · page ${pageNumber} of ${totalPages}`
          }
        />
      </Page>
    </Document>
  );
}

/** The schedule as a PDF, made in the browser (TR-8.2). */
export function schedulePdf(data: EventSchedule, size: 'LETTER' | 'A4'): Promise<Blob> {
  return pdf(<ScheduleDocument data={data} size={size} />).toBlob();
}
