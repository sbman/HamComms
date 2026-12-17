function columns(count: number) {
  return { gridTemplateColumns: `repeat(${count}, minmax(0, 1fr))` };
}

interface SMeterProps {
  filled: number;
  total: number;
  /** What is being counted, e.g. "Slots filled". */
  label: string;
}

/** Event-wide staffing meter styled like a signal-strength meter (Style Guide §6.8). */
export function SMeter({ filled, total, label }: SMeterProps) {
  const segments = Array.from({ length: total }, (_, i) => i);
  return (
    <div role="img" aria-label={`${label}: ${filled} of ${total}`} className="lcd px-3.5 py-3">
      <div
        aria-hidden="true"
        className="grid gap-[3px] font-readout text-[11px] text-label"
        style={columns(total)}
      >
        {segments.map((i) => (
          <span key={i}>{i % 2 === 0 ? i + 1 : ''}</span>
        ))}
      </div>
      <div aria-hidden="true" className="mt-1 grid gap-[3px]" style={columns(total)}>
        {segments.map((i) => (
          <span
            key={i}
            className={`h-[18px] ${i < filled ? 'glow-box bg-accent-fill' : 'bg-off'}`}
          />
        ))}
      </div>
      <div aria-hidden="true" className="mt-2 flex justify-between font-readout text-sm">
        <span className="uppercase">{label}</span>
        <span className="text-accent-text">
          {filled} / {total}
        </span>
      </div>
    </div>
  );
}

/** One station's slots: a segment per slot, then the count (Style Guide §6.8). */
export function SlotMeter({ filled, needed }: { filled: number; needed: number }) {
  const full = filled >= needed;
  return (
    <span
      role="img"
      aria-label={`${filled} of ${needed} slots filled`}
      className="inline-flex items-center gap-2.5"
    >
      <span aria-hidden="true" className="flex gap-[3px]">
        {Array.from({ length: needed }, (_, i) => (
          <span
            key={i}
            className={`block h-3.5 w-[18px] ${i < filled ? (full ? 'bg-ok' : 'bg-accent-fill') : 'bg-off'}`}
          />
        ))}
      </span>
      <span aria-hidden="true" className="font-readout text-sm">
        {filled}/{needed}
      </span>
    </span>
  );
}
