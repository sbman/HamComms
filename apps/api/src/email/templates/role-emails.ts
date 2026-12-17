import { escapeHtml, layout, type RenderedEmail } from './layout.ts';

/** A short email: a heading, paragraphs (the reason quoted), and a link. */
function simpleEmail(
  subject: string,
  paragraphs: string[],
  link: { url: string; label: string } | null,
  reason?: string,
): RenderedEmail {
  const html = [
    ...paragraphs.map((p) => `<p style="margin:0 0 12px">${escapeHtml(p)}</p>`),
    ...(reason
      ? [
          `<p style="margin:0 0 4px"><strong>Reason given:</strong></p>`,
          `<p style="margin:0 0 12px;white-space:pre-wrap">${escapeHtml(reason)}</p>`,
        ]
      : []),
    ...(link
      ? [`<p style="margin:0"><a href="${escapeHtml(link.url)}">${escapeHtml(link.label)}</a></p>`]
      : []),
  ].join('\n');
  const text = [
    ...paragraphs,
    ...(reason ? [`Reason given:\n${reason}`] : []),
    ...(link ? [`${link.label}: ${link.url}`] : []),
  ].join('\n\n');
  return { subject, html: layout({ title: subject, bodyHtml: html }), text: `${text}\n` };
}

/** FR-1.17: an Administrator took away someone's Event Administrator role. */
export function eventAdminRevokedEmail(data: {
  organizationName: string;
  reason: string;
  ownedEvents: number;
}): RenderedEmail {
  return simpleEmail(
    'Your Event Administrator role has been removed',
    [
      `An Administrator of ${data.organizationName} has removed your Event Administrator role. You can still request to work events as an Operator.`,
      ...(data.ownedEvents > 0
        ? [
            `The ${data.ownedEvents === 1 ? 'event you owned is' : `${data.ownedEvents} events you owned are`} now read-only until an Administrator transfers ${data.ownedEvents === 1 ? 'it' : 'them'} to another Event Administrator.`,
          ]
        : []),
    ],
    null,
    data.reason,
  );
}

/** FR-4.16: someone offered you an event. */
export function transferOfferedEmail(data: {
  eventName: string;
  offeredBy: string;
  url: string;
}): RenderedEmail {
  return simpleEmail(
    `${data.offeredBy} offered you ${data.eventName}`,
    [
      `${data.offeredBy} would like you to take over ${data.eventName} as its Event Administrator. Nothing changes until you accept.`,
      'If you accept, you’ll run the event, and its Event Organizers will see your contact details.',
    ],
    { url: data.url, label: 'Review the offer' },
  );
}

/** FR-4.16: the person you offered an event to accepted or declined it. */
export function transferAnsweredEmail(data: {
  eventName: string;
  recipient: string;
  accepted: boolean;
  url: string;
}): RenderedEmail {
  return simpleEmail(
    data.accepted
      ? `${data.recipient} took over ${data.eventName}`
      : `${data.recipient} declined ${data.eventName}`,
    [
      data.accepted
        ? `${data.recipient} accepted your offer and is now the Event Administrator of ${data.eventName}.`
        : `${data.recipient} declined your offer to take over ${data.eventName}. You still run it.`,
    ],
    { url: data.url, label: `Open ${data.eventName}` },
  );
}

/** FR-4.17: an Administrator suspended your event, or lifted the suspension. */
export function eventSuspensionEmail(data: {
  organizationName: string;
  eventName: string;
  suspended: boolean;
  reason?: string;
  url: string;
}): RenderedEmail {
  return simpleEmail(
    data.suspended ? `${data.eventName} has been suspended` : `${data.eventName} is visible again`,
    [
      data.suspended
        ? `An Administrator of ${data.organizationName} has suspended ${data.eventName}. Only its managers and the Administrators can see it until the suspension is lifted.`
        : `An Administrator of ${data.organizationName} has lifted the suspension of ${data.eventName}. Operators can see it again.`,
    ],
    { url: data.url, label: `Open ${data.eventName}` },
    data.suspended ? data.reason : undefined,
  );
}

/** FR-4.20: an existing member is invited to work an event. */
export function eventInvitedEmail(data: {
  eventName: string;
  inviterName: string;
  url: string;
}): RenderedEmail {
  return simpleEmail(
    `You're invited to work ${data.eventName}`,
    [
      `${data.inviterName} has invited you to help with communications at ${data.eventName}.`,
      'Open the event to see its details and stations, and ask to work it if you can.',
    ],
    { url: data.url, label: `Open ${data.eventName}` },
  );
}
