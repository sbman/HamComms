/** Indicator LED: lit amber (with glow in dark mode) or unlit. Decorative; state is conveyed elsewhere. */
export function Led({ on, className = '' }: { on: boolean; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`block size-1.5 shrink-0 rounded-full ${on ? 'glow-box bg-accent-fill' : 'bg-off'} ${className}`}
    />
  );
}
