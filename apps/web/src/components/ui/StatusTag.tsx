export type StationStatus = 'staffed' | 'short' | 'unstaffed' | 'assigned' | 'archived';

const STYLES: Record<StationStatus, { text: string; classes: string }> = {
  staffed: { text: 'Staffed', classes: 'border border-ok text-ok' },
  short: { text: 'Short', classes: 'border border-accent-text text-accent-text' },
  unstaffed: { text: 'Unstaffed', classes: 'border border-alert text-alert' },
  assigned: { text: 'Assigned', classes: 'bg-accent text-on-accent' },
  archived: { text: 'Archived', classes: 'border border-dashed border-label text-label' },
};

/** Status label: color is always paired with text (Style Guide §2.3, §6.7). */
export function StatusTag({ status, missing }: { status: StationStatus; missing?: number }) {
  const { text, classes } = STYLES[status];
  return (
    <span
      className={`inline-flex items-center rounded-[2px] px-2.5 py-1 font-readout text-sm uppercase ${classes}`}
    >
      {status === 'short' && missing ? `${text} ${missing}` : text}
    </span>
  );
}
