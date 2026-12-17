import sanitizeHtml from 'sanitize-html';

/**
 * The HTML allowed in event documentation and guidelines (TR-2.9, TR-5.15):
 * what the rich-text editor produces, and nothing that can run script, load
 * remote content or change the page's styling.
 */
const OPTIONS: sanitizeHtml.IOptions = {
  allowedTags: [
    'p',
    'br',
    'h2',
    'h3',
    'h4',
    'strong',
    'em',
    's',
    'u',
    'code',
    'pre',
    'blockquote',
    'ul',
    'ol',
    'li',
    'hr',
    'a',
  ],
  allowedAttributes: { a: ['href', 'rel'], ol: ['start'] },
  allowedSchemes: ['http', 'https', 'mailto', 'tel'],
  allowProtocolRelative: false,
  // Links open normally, and never give the target page a handle on ours.
  transformTags: {
    a: (tagName, attribs) => ({
      tagName,
      attribs: { ...attribs, rel: 'noopener noreferrer nofollow' },
    }),
    h1: 'h2',
    b: 'strong',
    i: 'em',
  },
  disallowedTagsMode: 'discard',
};

export function sanitizeRichText(html: string): string {
  const clean = sanitizeHtml(html, OPTIONS).trim();
  // An editor with nothing in it produces an empty paragraph.
  return clean === '<p></p>' ? '' : clean;
}
