import { escapeHtml, layout, type RenderedEmail } from './layout.ts';

/** A station's open hours in event time, e.g. "Mon 14 Jun 07:00 – 14:00 MDT". */
export function stationHours(opensAt: Date, closesAt: Date, timeZone: string): string {
  const day = (d: Date) =>
    new Intl.DateTimeFormat('en-GB', {
      timeZone,
      weekday: 'short',
      day: 'numeric',
      month: 'short',
    }).format(d);
  const time = (d: Date) =>
    new Intl.DateTimeFormat('en-GB', {
      timeZone,
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).format(d);
  const zone =
    new Intl.DateTimeFormat('en-US', { timeZone, timeZoneName: 'short' })
      .formatToParts(opensAt)
      .find((p) => p.type === 'timeZoneName')?.value ?? timeZone;
  const close =
    day(closesAt) === day(opensAt) ? time(closesAt) : `${day(closesAt)} ${time(closesAt)}`;
  return `${day(opensAt)} ${time(opensAt)} – ${close} ${zone}`;
}

export interface StationInfo {
  number: number;
  name: string;
  location: string | null;
  opensAt: Date;
  closesAt: Date;
}

const stationLine = (s: StationInfo, timeZone: string) =>
  `${String(s.number).padStart(2, '0')} ${s.name}, ${stationHours(s.opensAt, s.closesAt, timeZone)}${s.location ? `, ${s.location}` : ''}`;

function simpleEmail(subject: string, paragraphs: string[], link: { url: string; text: string }) {
  return {
    subject,
    html: layout({
      title: subject,
      bodyHtml: `${paragraphs.map((p) => `<p style="margin:0 0 12px">${escapeHtml(p)}</p>`).join('\n')}
<p style="margin:0"><a href="${escapeHtml(link.url)}">${escapeHtml(link.text)}</a></p>`,
    }),
    text: `${paragraphs.join('\n\n')}\n\n${link.text}: ${link.url}\n`,
  };
}

interface AssignmentEmailData {
  eventName: string;
  timeZone: string;
  url: string;
}

/** FR-11.6: you've been assigned to a station. */
export function assignedEmail(data: AssignmentEmailData & { station: StationInfo }): RenderedEmail {
  return simpleEmail(
    `You're assigned to ${data.eventName}`,
    [
      `You're assigned to work ${data.eventName} (your hours):`,
      stationLine(data.station, data.timeZone),
      'Your assignment, team and the station’s required gear are on the Mine page.',
    ],
    { url: data.url, text: 'See your assignment' },
  );
}

/** FR-11.6: you've been moved to another station, or your hours changed. */
export function movedEmail(
  data: AssignmentEmailData & { from: StationInfo; to: StationInfo },
): RenderedEmail {
  return simpleEmail(
    `Your assignment for ${data.eventName} has changed`,
    [
      `Your assignment for ${data.eventName} has changed.`,
      `Now: ${stationLine(data.to, data.timeZone)}`,
      `Before: ${stationLine(data.from, data.timeZone)}`,
    ],
    { url: data.url, text: 'See your assignment' },
  );
}

/** FR-11.6: you're no longer assigned to a station. */
export function unassignedEmail(
  data: AssignmentEmailData & { station: StationInfo; reason?: string },
): RenderedEmail {
  return simpleEmail(
    `Your assignment for ${data.eventName} has been removed`,
    [
      `You're no longer assigned to this station for ${data.eventName}:`,
      stationLine(data.station, data.timeZone),
      data.reason ?? 'If you think this is a mistake, contact the event’s Coordinator.',
    ],
    { url: data.url, text: 'Open the event' },
  );
}

/** FR-11.6: details changed for an event or station you're assigned to. */
export function eventUpdateEmail(data: {
  eventName: string;
  url: string;
  changes: string[];
}): RenderedEmail {
  return simpleEmail(
    `${data.eventName} has changed`,
    [
      `Details have changed for ${data.eventName}, which you're assigned to work:`,
      ...data.changes.map((c) => `• ${c}`),
    ],
    { url: data.url, text: 'Open the event' },
  );
}

/** Tells an event's Coordinators that an assigned operator withdrew. */
export function withdrawnEmail(data: {
  eventName: string;
  operator: string;
  stations: string[];
  url: string;
}): RenderedEmail {
  return simpleEmail(
    `${data.operator} withdrew from ${data.eventName}`,
    [
      `${data.operator} withdrew their request to work ${data.eventName}, so they've been removed from:`,
      ...data.stations.map((s) => `• ${s}`),
    ],
    { url: data.url, text: 'Open the coverage screen' },
  );
}

/** FR-11.7: an event manager's message to the event's operators. */
export function eventMessageEmail(data: {
  eventName: string;
  from: string;
  subject: string;
  body: string;
  url: string;
}): RenderedEmail {
  const subject = `${data.eventName}: ${data.subject}`;
  const footer = `Sent by ${data.from} through HamComms. Reply to this email to answer them.`;
  return {
    subject,
    html: layout({
      title: subject,
      bodyHtml: `<p style="margin:0 0 12px;white-space:pre-line">${escapeHtml(data.body)}</p>
<p style="margin:0 0 12px;color:#4A3A1C;font-size:14px">${escapeHtml(footer)}</p>
<p style="margin:0"><a href="${escapeHtml(data.url)}">Open ${escapeHtml(data.eventName)}</a></p>`,
    }),
    text: `${data.body}\n\n${footer}\n\nOpen the event: ${data.url}\n`,
  };
}
