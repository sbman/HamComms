import { useBranding } from '../lib/admin.ts';

/** The HAMCOMMS wordmark, with the organization's logo and name when set (NFR-3.5). */
export function Brand() {
  const branding = useBranding();
  const b = branding.data;
  const named = b && b.organizationName !== 'HamComms';
  return (
    <span className="flex items-center gap-3">
      {b?.hasLogo && (
        // Decorative: the organization's name is shown as text beside it.
        <img src="/api/v1/branding/logo" alt="" className="h-8 w-auto max-w-24 object-contain" />
      )}
      <span className="font-display text-base font-bold tracking-[0.12em] text-accent-text sm:text-lg">
        HAMCOMMS
      </span>
      {named && (
        <span className="hidden text-sm text-text-soft sm:inline">{b.organizationName}</span>
      )}
    </span>
  );
}
