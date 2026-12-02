import type { ReactNode } from 'react';
import { Button } from './Button.tsx';

/** Shown when a list or page has nothing to display yet. */
export function EmptyState({
  title,
  children,
  action,
}: {
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="lcd flex flex-col items-start gap-3 p-6">
      <p className="font-display text-lg font-bold tracking-[0.06em] text-accent-text uppercase">
        {title}
      </p>
      {children && <div className="max-w-prose text-text-soft">{children}</div>}
      {action}
    </div>
  );
}

/** Announced politely to screen readers; no animation (Style Guide §9). */
export function LoadingState({ label = 'Loading' }: { label?: string }) {
  return (
    <p
      role="status"
      className="readout-glow font-readout text-lg tracking-[0.1em] text-accent-text uppercase"
    >
      {label}…
    </p>
  );
}

export function ErrorState({
  title = 'Something went wrong',
  message,
  onRetry,
}: {
  title?: string;
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div role="alert" className="flex flex-col items-start gap-3 rounded border border-alert p-6">
      <p className="font-display text-lg font-bold tracking-[0.06em] text-alert uppercase">
        {title}
      </p>
      <p className="max-w-prose text-text-soft">{message}</p>
      {onRetry && (
        <Button variant="secondary" onClick={onRetry}>
          Try again
        </Button>
      )}
    </div>
  );
}
