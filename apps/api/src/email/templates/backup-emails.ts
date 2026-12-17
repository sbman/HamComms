import { escapeHtml, layout, type RenderedEmail } from './layout.ts';

/** TR-11.7: tells Administrators that the daily backup has failed for good. */
export function backupFailedEmail({
  appUrl,
  error,
}: {
  appUrl: string;
  error: string;
}): RenderedEmail {
  const subject = 'HamComms backup failed';
  const intro =
    'Today’s HamComms backup failed, and so did the retries. Until it works again, recent changes are not backed up.';
  const next =
    'Check the backup storage settings and the server logs, or ask whoever looks after the server. The details are below.';
  return {
    subject,
    html: layout({
      title: subject,
      bodyHtml: `<p style="margin:0 0 12px">${escapeHtml(intro)}</p>
<p style="margin:0 0 12px">${escapeHtml(next)}</p>
<p style="margin:0;font-family:'Share Tech Mono',monospace;font-size:14px;color:#6B4E12">${escapeHtml(error)}<br>${escapeHtml(appUrl)}</p>`,
    }),
    text: `${intro}\n\n${next}\n\n${error}\n${appUrl}\n`,
  };
}
