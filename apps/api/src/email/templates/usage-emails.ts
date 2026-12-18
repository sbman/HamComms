import { escapeHtml, layout, type RenderedEmail } from './layout.ts';

function simpleEmail(
  subject: string,
  paragraphs: string[],
  link: { url: string; label: string },
): RenderedEmail {
  const html = [
    ...paragraphs.map((p) => `<p style="margin:0 0 12px">${escapeHtml(p)}</p>`),
    `<p style="margin:0"><a href="${escapeHtml(link.url)}">${escapeHtml(link.label)}</a></p>`,
  ].join('\n');
  const text = [...paragraphs, `${link.label}: ${link.url}`].join('\n\n');
  return { subject, html: layout({ title: subject, bodyHtml: html }), text: `${text}\n` };
}

/** FR-16.6: a usage figure passed the warning level (sent once per figure per month). */
export const usageWarningEmail = (d: {
  label: string;
  used: string;
  limit: string;
  percent: number;
  url: string;
}) =>
  simpleEmail(
    `HamComms: ${d.label} at ${d.percent}% of its limit`,
    [
      `${d.label} is at ${d.used}, ${d.percent}% of the ${d.limit} limit set in HamComms' settings.`,
      'If the limit is your hosting plan’s, consider moving to a larger plan, or freeing space, before it is reached. You won’t get this warning again for this figure this month.',
    ],
    { url: d.url, label: 'Open the Usage page' },
  );
