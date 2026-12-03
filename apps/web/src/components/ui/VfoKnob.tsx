import { useEffect, useEffectEvent, useRef, type KeyboardEvent, type PointerEvent } from 'react';

// Interaction tuning (Style Guide §6.9).
const WHEEL_PX_PER_STEP = 80;
const WHEEL_PX_PER_LINE = 33;
const DRAG_PX_PER_STEP = 12;
const PAGE_STEP = 5;
const MAX_TICKS = 60;

interface VfoKnobProps {
  value: number;
  onChange: (value: number) => void;
  /** Accessible name, e.g. "Time cursor". */
  label: string;
  min?: number;
  max: number;
  /** Readable description of a value for screen readers, e.g. "10:00, 6 of 11 on duty". */
  valueText?: (value: number) => string;
  /** Diameter in pixels. */
  size?: number;
  /**
   * Show ◀ ▶ step keys beside the knob (recommended; the main input on touch
   * screens). `decrease`/`increase` are the visible text; the optional
   * descriptions are added for screen readers after it (WCAG 2.5.3 keeps the
   * visible text in the accessible name).
   */
  stepButtons?: {
    decrease: string;
    increase: string;
    decreaseDescription?: string;
    increaseDescription?: string;
  };
}

/**
 * The signature tuning dial (Style Guide §6.9). Turn it with the mouse wheel
 * while the pointer is over it (the page doesn't scroll), by dragging
 * sideways, or with the keyboard: arrows ±1, Page Up/Down ±5, Home/End.
 * Values are clamped; the knob doesn't wrap around.
 */
export function VfoKnob({
  value,
  onChange,
  label,
  min = 0,
  max,
  valueText,
  size = 220,
  stepButtons,
}: VfoKnobProps) {
  const knobRef = useRef<HTMLDivElement>(null);
  const wheelAccumulator = useRef(0);
  const drag = useRef<{ startX: number; startValue: number } | null>(null);

  const clamp = (v: number) => Math.min(max, Math.max(min, v));
  const setValue = (v: number) => {
    const next = clamp(v);
    if (next !== value) onChange(next);
  };

  // React's onWheel is passive and can't stop the page scrolling, so attach
  // the listener directly with passive: false.
  const handleWheel = useEffectEvent((event: WheelEvent) => {
    event.preventDefault();
    const dy = event.deltaMode === 1 ? event.deltaY * WHEEL_PX_PER_LINE : event.deltaY;
    wheelAccumulator.current += dy;
    let steps = 0;
    while (Math.abs(wheelAccumulator.current) >= WHEEL_PX_PER_STEP) {
      const direction = wheelAccumulator.current < 0 ? 1 : -1; // wheel up = next step
      wheelAccumulator.current += direction * WHEEL_PX_PER_STEP;
      steps += direction;
    }
    if (steps !== 0) setValue(value + steps);
  });

  useEffect(() => {
    const element = knobRef.current;
    if (!element) return;
    const listener = (event: WheelEvent) => handleWheel(event);
    element.addEventListener('wheel', listener, { passive: false });
    return () => element.removeEventListener('wheel', listener);
  }, []);

  const handleKeyDown = (event: KeyboardEvent) => {
    const moves: Record<string, number> = {
      ArrowRight: value + 1,
      ArrowUp: value + 1,
      ArrowLeft: value - 1,
      ArrowDown: value - 1,
      PageUp: value + PAGE_STEP,
      PageDown: value - PAGE_STEP,
      Home: min,
      End: max,
    };
    const next = moves[event.key];
    if (next === undefined) return;
    event.preventDefault();
    setValue(next);
  };

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    // Keep receiving moves while dragging outside the knob.
    event.currentTarget.setPointerCapture?.(event.pointerId);
    drag.current = { startX: event.clientX, startValue: value };
  };
  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!drag.current) return;
    const steps = Math.trunc((event.clientX - drag.current.startX) / DRAG_PX_PER_STEP);
    setValue(drag.current.startValue + steps);
  };
  const endDrag = () => {
    drag.current = null;
  };

  const stepCount = max - min + 1;
  const angle = ((value - min) * 360) / stepCount;
  const radius = size / 2;
  const ringInset = Math.round(size * 0.09);
  const capInset = Math.round(size * 0.18);
  const capSize = size - capInset * 2;
  const dimple = Math.round(capSize * 0.18);
  const majorEvery = stepCount % 5 === 0 ? 5 : stepCount % 4 === 0 ? 4 : 1;
  const ticks = stepCount <= MAX_TICKS ? Array.from({ length: stepCount }, (_, i) => i) : [];
  const keyClasses =
    'key-face focus-ring h-11 min-w-18 px-3 font-readout text-base text-accent-text disabled:cursor-not-allowed disabled:opacity-50';

  return (
    <div className="flex flex-col items-center gap-3">
      <div
        ref={knobRef}
        role="slider"
        tabIndex={0}
        aria-label={label}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={value}
        aria-valuetext={valueText?.(value)}
        aria-orientation="horizontal"
        onKeyDown={handleKeyDown}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        className="focus-ring relative shrink-0 cursor-ew-resize touch-none rounded-full select-none"
        style={{ width: size, height: size }}
      >
        {ticks.map((i) => (
          <span
            key={i}
            aria-hidden="true"
            className={`absolute top-0 w-0.5 ${i === value - min ? 'bg-ok' : 'bg-label'}`}
            style={{
              left: radius - 1,
              height: Math.round(size * (i % majorEvery === 0 ? 0.065 : 0.04)),
              transformOrigin: `1px ${radius}px`,
              transform: `rotate(${(i * 360) / stepCount}deg)`,
            }}
          />
        ))}
        <div
          aria-hidden="true"
          className="knurl knob-shadow absolute rounded-full transition-transform duration-120"
          style={{ inset: ringInset, transform: `rotate(${angle}deg)` }}
        />
        <div
          aria-hidden="true"
          className="absolute rounded-full border border-key-border bg-key transition-transform duration-120"
          style={{ inset: capInset, transform: `rotate(${angle}deg)` }}
        >
          <span
            className="absolute rounded-full bg-bg shadow-[inset_0_3px_6px_var(--ro-knob-shadow)]"
            style={{
              width: dimple,
              height: dimple,
              left: (capSize - dimple) / 2 - 1,
              top: Math.round(capSize * 0.1),
            }}
          />
          <span
            className="absolute top-[3px] w-1 rounded-full bg-accent-fill"
            style={{ left: capSize / 2 - 3, height: Math.round(capSize * 0.07) }}
          />
        </div>
      </div>
      {stepButtons && (
        <div className="flex gap-2.5">
          <button
            type="button"
            disabled={value <= min}
            onClick={() => setValue(value - 1)}
            className={keyClasses}
          >
            <span aria-hidden="true">◀ </span>
            {stepButtons.decrease}
            {stepButtons.decreaseDescription && (
              <>
                {' '}
                <span className="sr-only">({stepButtons.decreaseDescription})</span>
              </>
            )}
          </button>
          <button
            type="button"
            disabled={value >= max}
            onClick={() => setValue(value + 1)}
            className={keyClasses}
          >
            {stepButtons.increase}
            {stepButtons.increaseDescription && (
              <>
                {' '}
                <span className="sr-only">({stepButtons.increaseDescription})</span>
              </>
            )}
            <span aria-hidden="true"> ▶</span>
          </button>
        </div>
      )}
    </div>
  );
}
