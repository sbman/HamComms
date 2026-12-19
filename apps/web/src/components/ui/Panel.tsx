import { useId, type ReactNode } from 'react';

interface PanelProps {
  /** `section` groups a part of a page; `item` is one thing in a list inside a section. */
  variant?: 'section' | 'item';
  /** The element: a section or article stands alone, `li` sits in a list. */
  as?: 'section' | 'article' | 'div' | 'li';
  /** A heading names the panel; a section panel's heading is the section's h2. */
  heading?: ReactNode;
  headingLevel?: 2 | 3;
  /** A link or key at the top right, e.g. "See all". */
  action?: ReactNode;
  className?: string;
  children: ReactNode;
}

const SURFACES = {
  section: 'lcd p-4 sm:p-5',
  item: 'rounded border border-line-subtle bg-panel p-4',
} as const;

/**
 * Groups information that belongs together (Style Guide §6.11, NFR-1.7): the
 * boxed look used across the app, with an inner variant for items in a section.
 */
export function Panel({
  variant = 'section',
  as,
  heading,
  headingLevel = variant === 'section' ? 2 : 3,
  action,
  className = '',
  children,
}: PanelProps) {
  const headingId = useId();
  const Element = as ?? (variant === 'section' ? 'section' : 'div');
  const Heading = headingLevel === 2 ? 'h2' : 'h3';
  return (
    <Element
      {...(heading && (Element === 'section' || Element === 'article')
        ? { 'aria-labelledby': headingId }
        : {})}
      className={`flex flex-col gap-3 ${SURFACES[variant]} ${className}`}
    >
      {(heading || action) && (
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          {heading && (
            <Heading
              id={headingId}
              className={
                variant === 'section'
                  ? 'label-caps print:text-text'
                  : 'font-display font-bold tracking-[0.04em] text-accent-text uppercase'
              }
            >
              {heading}
            </Heading>
          )}
          {action}
        </div>
      )}
      {children}
    </Element>
  );
}
