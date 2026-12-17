import { escapeHtml, layout, type RenderedEmail } from './layout.ts';

interface CoordinatorEmailData {
  organizationName: string;
  eventName: string;
  eventUrl: string;
}

/**
 * FR-1.5, FR-1.12: tells an operator they now coordinate an event, and that the
 * event's Event Organizers will see their contact details.
 */
export function coordinatorAppointedEmail(data: CoordinatorEmailData): RenderedEmail {
  const subject = `You're an Event Coordinator for ${data.eventName}`;
  const intro = `You are now an Event Coordinator for ${data.eventName} in ${data.organizationName}. You can edit the event, its stations and documentation, and manage its staffing.`;
  const notice =
    'Your name, callsign, email address and mobile phone number will be visible to the event’s Event Organizers, whatever your contact-sharing setting.';
  return {
    subject,
    html: layout({
      title: subject,
      bodyHtml: `<p style="margin:0 0 12px">${escapeHtml(intro)}</p>
<p style="margin:0 0 12px"><strong>${escapeHtml(notice)}</strong></p>
<p style="margin:0"><a href="${escapeHtml(data.eventUrl)}">Open ${escapeHtml(data.eventName)}</a></p>`,
    }),
    text: `${intro}\n\n${notice}\n\nOpen the event: ${data.eventUrl}\n`,
  };
}
