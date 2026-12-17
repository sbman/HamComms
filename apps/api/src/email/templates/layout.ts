// Email templates are plain functions returning HTML and plain text (TR-6.3).
// Styles are inline because many email clients ignore <style> blocks.

export interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
}

export function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

/** Wraps already-escaped body HTML in the shared HamComms email layout. */
export function layout({ title, bodyHtml }: { title: string; bodyHtml: string }): string {
  return `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(title)}</title></head>
<body style="margin:0;padding:0;background:#F3EFE6;font-family:'IBM Plex Sans',Arial,sans-serif;color:#1C1407">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F3EFE6;padding:24px 12px">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#FFFFFF;border:1px solid #D6C8A8;border-radius:6px">
        <tr><td style="padding:16px 24px;border-bottom:3px solid #FFB000;font-family:'Chakra Petch',Arial,sans-serif;font-weight:700;font-size:18px;letter-spacing:2px;color:#8A5200">HAMCOMMS</td></tr>
        <tr><td style="padding:24px;font-size:16px;line-height:1.5">${bodyHtml}</td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}
