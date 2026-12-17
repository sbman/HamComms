import { PREVIEW_DATA_LABELS, PREVIEW_ROLE_LABELS } from '@hamcomms/shared';
import { Link, useNavigate } from 'react-router';
import { useSession } from '../lib/auth.ts';
import { useEndPreview } from '../lib/preview.ts';

const action =
  'focus-ring inline-flex h-11 items-center rounded border border-on-accent px-4 font-display text-xs font-bold tracking-[0.1em] uppercase';

/** Shown on every page while an Administrator previews a role (FR-1.13). */
export function PreviewBanner() {
  const { data: user } = useSession();
  const end = useEndPreview();
  const navigate = useNavigate();
  const preview = user?.preview;
  if (!preview) return null;

  return (
    <section
      aria-label="Role preview"
      className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 bg-accent px-4 py-2 text-on-accent lg:px-6 print:hidden"
    >
      <p>
        <strong className="font-display tracking-[0.08em] uppercase">Preview:</strong>{' '}
        {PREVIEW_ROLE_LABELS[preview.role]}
        {preview.eventName ? ` of ${preview.eventName}` : ''} · {PREVIEW_DATA_LABELS[preview.data]}{' '}
        · read-only
      </p>
      <div className="flex gap-2">
        <Link to="/admin/preview" className={action}>
          Change preview
        </Link>
        <button
          type="button"
          className={action}
          disabled={end.isPending}
          onClick={() =>
            end.mutate(undefined, { onSuccess: () => void navigate('/admin/preview') })
          }
        >
          End preview
        </button>
      </div>
    </section>
  );
}

/** FR-2.9: an Administrator who must set up two-step sign-in before their rights apply. */
export function MfaSetupBanner() {
  const { data: user } = useSession();
  if (!user?.mfaSetupNeeded) return null;
  return (
    <section
      aria-label="Two-step sign-in needed"
      className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 bg-accent px-4 py-2 text-on-accent lg:px-6 print:hidden"
    >
      <p>
        Your organization requires two-step sign-in for Administrators. Until you set it up, you
        have Operator rights only.
      </p>
      <Link to="/profile" className={action}>
        Set it up
      </Link>
    </section>
  );
}
