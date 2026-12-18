import { escapeHtml, layout, type RenderedEmail } from './layout.ts';

function simpleEmail(
  subject: string,
  paragraphs: string[],
  link: { url: string; label: string } | null,
): RenderedEmail {
  const html = [
    ...paragraphs.map((p) => `<p style="margin:0 0 12px">${escapeHtml(p)}</p>`),
    ...(link
      ? [`<p style="margin:0"><a href="${escapeHtml(link.url)}">${escapeHtml(link.label)}</a></p>`]
      : []),
  ].join('\n');
  const text = [...paragraphs, ...(link ? [`${link.label}: ${link.url}`] : [])].join('\n\n');
  return { subject, html: layout({ title: subject, bodyHtml: html }), text: `${text}\n` };
}

/** FR-21.4, FR-15.15: sent to the address before it is removed from the account. */
export const accountClosedEmail = (d: { byAdministrator: boolean }) =>
  simpleEmail(
    'Your HamComms account is closed',
    [
      d.byAdministrator
        ? 'Your HamComms account was closed because it hadn’t been used for a long time, as our privacy policy describes.'
        : 'You closed your HamComms account.',
      'Your profile, contact details, home location and gear have been deleted. Events you worked and reports you wrote are kept under “Former member”, without your name or callsign.',
      'If you want to volunteer again, ask a member to invite you, or request an invitation.',
    ],
    null,
  );

/** FR-15.15: the dormant-account notice, at least 30 days before closing. */
export const closureNoticeEmail = (d: { years: number; days: number; signInUrl: string }) =>
  simpleEmail(
    'Your HamComms account will be closed unless you sign in',
    [
      `You haven’t signed in to HamComms for ${d.years} ${d.years === 1 ? 'year' : 'years'}. Under our privacy policy, accounts that aren’t used are closed, so your details aren’t kept longer than needed.`,
      `If you want to keep your account, sign in within ${d.days} days. Otherwise an Administrator may close it: your profile, contact details and gear would be deleted, and your history kept as “Former member”.`,
    ],
    { url: d.signInUrl, label: 'Sign in' },
  );

/** FR-15.13: an event will be removed; its Event Administrators can export it first. */
export const removalNoticeEmail = (d: { eventName: string; days: number; exportUrl: string }) =>
  simpleEmail(
    `${d.eventName} will be removed from HamComms`,
    [
      `${d.eventName} ended long enough ago that, under our data retention policy, an Administrator can remove it in ${d.days} days or later. Removal deletes its stations, documents, requests, assignments, reports and files; operators keep a short entry in their history.`,
      'If you want a copy, download its data now. To keep the event for reference, ask an Administrator to exempt it.',
    ],
    { url: d.exportUrl, label: 'Open the event' },
  );

/** FR-15.10: the monthly summary for Administrators. */
export const retentionSummaryEmail = (d: {
  toArchive: number;
  toRemove: number;
  toClose: number;
  url: string;
  /** FR-16.6: the usage figures, one line each. */
  usage?: string[];
}) =>
  simpleEmail(
    'HamComms: monthly summary',
    [
      'Under the data retention policy, these are due now:',
      `Events to archive: ${d.toArchive}. Events to remove: ${d.toRemove}. Accounts to close: ${d.toClose}.`,
      'Nothing happens until an Administrator acts on them.',
      ...(d.usage?.length ? ['Usage of the hosting plans:', ...d.usage] : []),
    ],
    { url: d.url, label: 'Open the retention view' },
  );

/** FR-21.5: a member reported something to the Administrators. */
export const memberReportEmail = (d: { subject: string; reporter: string; url: string }) =>
  simpleEmail(
    `Report to Administrators: ${d.subject}`,
    [`${d.reporter} reported ${d.subject}. Read the report and decide what to do.`],
    { url: d.url, label: 'Open reports' },
  );
