import { escapeHtml, layout, type RenderedEmail } from './layout.ts';

interface CoordinatorEmailData {
  organizationName: string;
  raceName: string;
  raceUrl: string;
}

/**
 * FR-1.5, FR-1.12: tells an operator they now coordinate a race, and that the
 * race's Race Organizers will see their contact details.
 */
export function coordinatorAppointedEmail(data: CoordinatorEmailData): RenderedEmail {
  const subject = `You're a Race Coordinator for ${data.raceName}`;
  const intro = `You are now a Race Coordinator for ${data.raceName} in ${data.organizationName}. You can edit the race, its stations and documentation, and manage its staffing.`;
  const notice =
    'Your name, callsign, email address and mobile phone number will be visible to the race’s Race Organizers, whatever your contact-sharing setting.';
  return {
    subject,
    html: layout({
      title: subject,
      bodyHtml: `<p style="margin:0 0 12px">${escapeHtml(intro)}</p>
<p style="margin:0 0 12px"><strong>${escapeHtml(notice)}</strong></p>
<p style="margin:0"><a href="${escapeHtml(data.raceUrl)}">Open ${escapeHtml(data.raceName)}</a></p>`,
    }),
    text: `${intro}\n\n${notice}\n\nOpen the race: ${data.raceUrl}\n`,
  };
}
