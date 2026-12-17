import { useEffect } from 'react';
import { useLocation } from 'react-router';
import { PageHeader } from '../PageHeader.tsx';
import { GUIDE_SECTIONS } from './guide-content.tsx';

/**
 * The user guide for Event Administrators and Administrators: one page, a section per part of the app,
 * each with an anchor the top bar's Help button links to.
 */
export function UserGuidePage() {
  const { hash } = useLocation();

  // Open at the section in the link, and move focus there for keyboard and screen-reader users.
  useEffect(() => {
    const id = decodeURIComponent(hash.slice(1));
    const heading = id ? document.getElementById(id) : null;
    if (!heading) return;
    heading.scrollIntoView?.({ block: 'start' });
    heading.focus({ preventScroll: true });
  }, [hash]);

  return (
    <div className="flex max-w-3xl flex-col gap-8">
      <PageHeader title="User guide">
        How each part of HamComms works. The Help button in the top bar opens the section for the
        page you’re on.
      </PageHeader>

      <nav aria-labelledby="guide-contents" className="lcd p-5">
        <h2 id="guide-contents" className="label-caps mb-3">
          Contents
        </h2>
        <ol className="grid gap-x-6 gap-y-1 sm:grid-cols-2">
          {GUIDE_SECTIONS.map((section) => (
            <li key={section.id}>
              <a href={`#${section.id}`} className="focus-ring text-accent-text underline">
                {section.title}
              </a>
            </li>
          ))}
        </ol>
      </nav>

      {GUIDE_SECTIONS.map((section) => (
        <section
          key={section.id}
          aria-labelledby={section.id}
          className="rich-text scroll-mt-4 border-t border-line pt-6"
        >
          <h2 id={section.id} tabIndex={-1} className="outline-none">
            {section.title}
          </h2>
          {section.content}
          <p>
            <a href="#guide-contents" className="focus-ring text-sm">
              Back to contents
            </a>
          </p>
        </section>
      ))}
    </div>
  );
}
