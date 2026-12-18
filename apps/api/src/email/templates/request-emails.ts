import { escapeHtml, layout, type RenderedEmail } from './layout.ts';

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

const IGNORE = 'If you didn’t ask for this, you can ignore this email.';

/** FR-18.2: confirm the address before the request is considered. */
export const requestConfirmEmail = (d: { url: string }) =>
  simpleEmail(
    'Confirm your request to join HamComms',
    [
      'Someone asked to join HamComms, a site where amateur radio operators volunteer communications for public events, with this email address.',
      'Confirm your address to send the request. The link works for 7 days.',
      IGNORE,
    ],
    { url: d.url, label: 'Confirm my request' },
  );

/** FR-18.3: the address already has an account. */
export const alreadyMemberEmail = (d: { signInUrl: string; resetUrl: string }) =>
  simpleEmail(
    'You already have a HamComms account',
    [
      'Someone asked to join HamComms with this email address, but it already has an account.',
      `Sign in, or if you’ve forgotten your password, reset it: ${d.resetUrl}`,
      IGNORE,
    ],
    { url: d.signInUrl, label: 'Sign in' },
  );

/** FR-18.3: a request from this address is already being considered. */
export const requestPendingEmail = () =>
  simpleEmail(
    'Your request to join HamComms is being considered',
    [
      'Someone asked to join HamComms with this email address, but a request from it is already being considered. We’ll email you when it has been decided.',
      IGNORE,
    ],
    null,
  );

/** FR-18.8: a declined requester asked again too soon. */
export const requestTooSoonEmail = (d: { after: string }) =>
  simpleEmail(
    'You can ask to join HamComms again later',
    [
      `A request to join HamComms from this address was declined recently. You can ask again after ${d.after}.`,
      IGNORE,
    ],
    null,
  );

/** FR-18.6: a member is asked to vouch for someone. */
export const vouchRequestEmail = (d: { name: string; callsign: string; url: string }) =>
  simpleEmail(
    `Can you vouch for ${d.name} (${d.callsign})?`,
    [
      `${d.name} (${d.callsign}) has asked to join HamComms and named you as a member who knows them.`,
      'Vouch for them only if you know them and trust them to volunteer responsibly. If you don’t know them, decline: an Administrator will review the request instead.',
    ],
    { url: d.url, label: 'Vouch or decline' },
  );

/** FR-18.6: the named member's account is too new to vouch. */
export const vouchTooNewEmail = (d: { name: string; days: number }) =>
  simpleEmail(
    `${d.name} named you to vouch for them`,
    [
      `${d.name} has asked to join HamComms and named you as a member who knows them. Members can vouch once their account is ${d.days} days old, so an Administrator will review the request instead.`,
    ],
    null,
  );

/** FR-18.8: a request was declined. */
export const requestDeclinedEmail = (d: { reason?: string | null; retryAfter: string }) =>
  simpleEmail(
    'Your request to join HamComms',
    [
      'Thank you for your interest in HamComms. Your request to join wasn’t approved.',
      `You can ask again after ${d.retryAfter}, or ask a member who knows you to invite you.`,
    ],
    null,
    d.reason ? { label: 'Reason given:', text: d.reason } : undefined,
  );

/** FR-18.7: a request is waiting for an Administrator. */
export const requestReviewEmail = (d: { name: string; callsign: string; url: string }) =>
  simpleEmail(
    `Request to join: ${d.name} (${d.callsign})`,
    [`${d.name} (${d.callsign})’s request to join HamComms needs an Administrator’s review.`],
    { url: d.url, label: 'Review requests' },
  );

/** FR-7.14: a member's callsign was changed; sent to the account's address. */
export const callsignChangedEmail = (d: {
  oldCallsign: string;
  newCallsign: string;
  byAdministrator: boolean;
  profileUrl: string;
}) =>
  simpleEmail(
    `Your HamComms callsign is now ${d.newCallsign}`,
    [
      `The callsign on your HamComms account was changed from ${d.oldCallsign} to ${d.newCallsign}${d.byAdministrator ? ' by an Administrator' : ''}.`,
      'Your events, history and groups move with it. If you didn’t make this change, sign in and change your password, then contact an Administrator.',
    ],
    { url: d.profileUrl, label: 'Open my profile' },
  );
