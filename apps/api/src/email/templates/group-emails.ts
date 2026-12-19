import { escapeHtml, layout, type RenderedEmail } from './layout.ts';

/** A short email: paragraphs, an optional quoted reason, and a link. */
function simpleEmail(
  subject: string,
  paragraphs: string[],
  link: { url: string; label: string } | null,
  quoted?: { label: string; text: string },
): RenderedEmail {
  const html = [
    ...paragraphs.map((p) => `<p style="margin:0 0 12px">${escapeHtml(p)}</p>`),
    ...(quoted
      ? [
          `<p style="margin:0 0 4px"><strong>${escapeHtml(quoted.label)}</strong></p>`,
          `<p style="margin:0 0 12px;white-space:pre-wrap">${escapeHtml(quoted.text)}</p>`,
        ]
      : []),
    ...(link
      ? [`<p style="margin:0"><a href="${escapeHtml(link.url)}">${escapeHtml(link.label)}</a></p>`]
      : []),
  ].join('\n');
  const text = [
    ...paragraphs,
    ...(quoted ? [`${quoted.label}\n${quoted.text}`] : []),
    ...(link ? [`${link.label}: ${link.url}`] : []),
  ].join('\n\n');
  return { subject, html: layout({ title: subject, bodyHtml: html }), text: `${text}\n` };
}

/** FR-17.6: a Group Manager invited a member to join their group. */
export function groupInvitedEmail(d: { groupName: string; inviter: string; url: string }) {
  return simpleEmail(
    `You're invited to join ${d.groupName}`,
    [
      `${d.inviter} has invited you to join ${d.groupName} on HamComms.`,
      'Members see the events the group shares with them, and each other’s names and callsigns.',
    ],
    { url: d.url, label: 'See the invitation' },
  );
}

/** FR-17.5: someone asked to join a group that approves members. */
export function joinRequestEmail(d: { groupName: string; who: string; url: string }) {
  return simpleEmail(
    `${d.who} asked to join ${d.groupName}`,
    [`${d.who} would like to join ${d.groupName}. Approve or decline them on the group’s page.`],
    { url: d.url, label: `Open ${d.groupName}` },
  );
}

/** FR-17.12: a Group Manager's message to every member. */
export function groupMessageEmail(d: {
  groupName: string;
  sender: string;
  subject: string;
  message: string;
  url: string;
}) {
  return simpleEmail(
    `[${d.groupName}] ${d.subject}`,
    [`${d.sender} sent this to the members of ${d.groupName}:`],
    { url: d.url, label: `Open ${d.groupName}` },
    { label: d.subject, text: d.message },
  );
}

/** FR-17.14: a group's event opened for requests. */
export function groupEventOpenEmail(d: { groupName: string; eventName: string; url: string }) {
  return simpleEmail(
    `${d.eventName} is open for requests`,
    [
      `${d.eventName}, an event of ${d.groupName}, is now open for requests. Ask to work it if you can.`,
      'You get these emails because you asked to on the group’s page; you can turn them off there.',
    ],
    { url: d.url, label: `Open ${d.eventName}` },
  );
}

/** FR-17.13: an Administrator suspended a group, or lifted the suspension. */
export function groupSuspensionEmail(d: {
  groupName: string;
  suspended: boolean;
  reason?: string;
  url: string;
}) {
  return simpleEmail(
    d.suspended ? `${d.groupName} has been suspended` : `${d.groupName} is visible again`,
    [
      d.suspended
        ? `An Administrator has suspended ${d.groupName}. It is hidden from the group directory until the suspension is lifted.`
        : `An Administrator has lifted the suspension of ${d.groupName}.`,
    ],
    { url: d.url, label: `Open ${d.groupName}` },
    d.suspended && d.reason ? { label: 'Reason given:', text: d.reason } : undefined,
  );
}

/** FR-4.22: a group used to limit who sees events was deleted. */
export function visibilityGroupDeletedEmail(d: {
  groupName: string;
  eventName: string;
  url: string;
}) {
  return simpleEmail(
    `${d.eventName} is now Invite only`,
    [
      `${d.groupName}, which ${d.eventName} was limited to, has been deleted. The event is now Invite only: invite the operators you want, or choose another group.`,
    ],
    { url: d.url, label: `Open ${d.eventName}` },
  );
}

/** FR-17.21: a club application arrived. */
export function clubApplicationEmail(d: { clubName: string; applicant: string; url: string }) {
  return simpleEmail(
    `Club application: ${d.clubName}`,
    [
      `${d.applicant} has applied for ${d.clubName} to become a verified club.`,
      'Before approving, confirm with the club’s representative, using contact details from an independent public source such as the club’s own website.',
    ],
    { url: d.url, label: 'Review the application' },
  );
}

/** FR-17.18: asks the club's representative to confirm or deny the application. */
export function clubConfirmationEmail(d: {
  clubName: string;
  applicant: string;
  groupName: string;
  url: string;
}) {
  return simpleEmail(
    `Is ${d.clubName} setting up a group on HamComms?`,
    [
      `${d.applicant} has asked for the group “${d.groupName}” on HamComms, a site where amateur radio operators volunteer communications for public events, to be shown as ${d.clubName}.`,
      'You were given as someone who can speak for the club. Please tell us whether the club is involved: use the link to confirm or deny. If you don’t know anything about this, choose deny.',
    ],
    { url: d.url, label: 'Confirm or deny' },
  );
}

/** FR-17.17, FR-17.19: the decision on a club application. */
export function clubDecisionEmail(d: {
  clubName: string;
  approved: boolean;
  kind: 'new' | 'change';
  reason?: string;
  url: string;
}) {
  const subject = d.approved
    ? d.kind === 'new'
      ? `${d.clubName} is now a verified club`
      : `The change to ${d.clubName} was approved`
    : `Your application for ${d.clubName} was declined`;
  return simpleEmail(
    subject,
    [
      d.approved
        ? d.kind === 'new'
          ? `An Administrator has verified ${d.clubName} with the club. It is now shown as a verified club on its page and its events.`
          : `An Administrator approved the new name or callsign for ${d.clubName}.`
        : `An Administrator declined the application for ${d.clubName}.`,
    ],
    { url: d.url, label: 'Open the group' },
    !d.approved && d.reason ? { label: 'Reason given:', text: d.reason } : undefined,
  );
}

/** FR-17.19: an Administrator removed a group's club status. */
export function clubStatusRemovedEmail(d: { groupName: string; reason: string; url: string }) {
  return simpleEmail(
    `${d.groupName} is no longer a verified club`,
    [
      `An Administrator has removed ${d.groupName}’s verified club status. It carries on as a team.`,
    ],
    { url: d.url, label: `Open ${d.groupName}` },
    { label: 'Reason given:', text: d.reason },
  );
}

/** FR-14.7: a new member has one of the group's helpers' callsigns. */
export function helperMatchEmail(d: { groupName: string; helper: string; url: string }) {
  return simpleEmail(
    `Is a new member one of ${d.groupName}'s helpers?`,
    [
      `Someone has joined HamComms with the callsign of ${d.helper}, one of ${d.groupName}'s helpers who isn't on HamComms.`,
      'If it is the same person, confirm it on the group’s page: their last 60 days of helping become part of their history, and their future assignments become theirs. If not, decline it.',
    ],
    { url: d.url, label: `Open ${d.groupName}` },
  );
}
