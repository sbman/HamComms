import { escapeHtml, layout, type RenderedEmail } from './layout.ts';

/** A simple message for checking that email delivery works. */
export function testEmail({ appUrl, sentAt }: { appUrl: string; sentAt: Date }): RenderedEmail {
  const time = sentAt.toISOString();
  const subject = 'HamComms test email';
  return {
    subject,
    html: layout({
      title: subject,
      bodyHtml: `<p style="margin:0 0 12px">This is a test message from HamComms. If you can read it, email delivery is working.</p>
<p style="margin:0;font-family:'Share Tech Mono',monospace;font-size:14px;color:#6B4E12">Sent ${escapeHtml(time)} · ${escapeHtml(appUrl)}</p>`,
    }),
    text: `This is a test message from HamComms. If you can read it, email delivery is working.\n\nSent ${time} · ${appUrl}\n`,
  };
}
