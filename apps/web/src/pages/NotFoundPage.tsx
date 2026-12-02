import { Link } from 'react-router';

export function NotFoundPage() {
  return (
    <div className="flex max-w-xl flex-col items-start gap-4">
      <p
        aria-hidden="true"
        className="readout-glow font-readout text-[64px] leading-none text-accent-text"
      >
        404
      </p>
      <h1 className="font-display text-[28px] font-bold tracking-[0.04em] text-accent-text uppercase">
        No signal
      </h1>
      <p className="text-text-soft">
        We couldn't find that page. It may have moved, or the link may be wrong.
      </p>
      <Link
        to="/"
        className="focus-ring font-display font-semibold tracking-[0.08em] text-accent-text uppercase underline"
      >
        Go to the home page
      </Link>
    </div>
  );
}
