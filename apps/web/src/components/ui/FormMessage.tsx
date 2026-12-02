import type { ReactNode } from 'react';

/** A message above or below a form: an error (announced) or a confirmation (polite). */
export function FormMessage({
  tone,
  children,
}: {
  tone: 'error' | 'success';
  children: ReactNode;
}) {
  return tone === 'error' ? (
    <p role="alert" className="rounded border border-alert px-4 py-3 text-alert">
      {children}
    </p>
  ) : (
    <p role="status" className="rounded border border-ok px-4 py-3 text-text">
      {children}
    </p>
  );
}
