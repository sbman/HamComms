import { mapLink, utcToZoned, type MyAssignment } from '@hamcomms/shared';
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { GearIcon, SlotMeter } from '../../components/ui/index.ts';
import { formatDay, formatOpenHours, formatTime, timeZoneAbbreviation } from '../../lib/format.ts';

const DAY = 86_400_000;

/** "T-195D", "TODAY" or "DONE". */
function countdown(opensAt: string, closesAt: string, now = Date.now()) {
  if (now > Date.parse(closesAt)) return 'DONE';
  const days = Math.ceil((Date.parse(opensAt) - now) / DAY);
  return days <= 0 ? 'TODAY' : `T-${days}D`;
}

const KEY =
  'key-face focus-ring flex min-h-[58px] flex-col items-start justify-center gap-1 px-3 text-left';

function FunctionKey({
  fkey,
  label,
  to,
  href,
  disabledReason,
}: {
  fkey: string;
  label: string;
  to?: string;
  href?: string;
  disabledReason?: string;
}) {
  const face: ReactNode = (
    <>
      <span aria-hidden="true" className="font-readout text-[11px] text-label">
        {fkey}
      </span>
      <span className="font-display text-[15px] font-semibold tracking-wider uppercase">
        {label}
      </span>
    </>
  );
  if (disabledReason)
    return (
      <span className="flex flex-col gap-1">
        <button
          type="button"
          disabled
          aria-describedby={`${fkey}-why`}
          className={`${KEY} cursor-not-allowed opacity-50`}
        >
          {face}
        </button>
        <span id={`${fkey}-why`} className="text-xs text-text-soft">
          {disabledReason}
        </span>
      </span>
    );
  if (href)
    return (
      <a href={href} target="_blank" rel="noopener noreferrer" className={KEY}>
        {face}
        <span className="sr-only">(opens in a new tab)</span>
      </a>
    );
  return (
    <Link to={to!} className={KEY}>
      {face}
    </Link>
  );
}

/** Ticks are a personal packing aid, kept in this browser only (Style Guide §8). */
function useBringList(assignmentId: string) {
  const key = `hamcomms.bring.${assignmentId}`;
  const [ticked, setTicked] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(key) ?? '[]') as string[];
    } catch {
      return [];
    }
  });
  const toggle = (id: string) => {
    const next = ticked.includes(id) ? ticked.filter((t) => t !== id) : [...ticked, id];
    setTicked(next);
    localStorage.setItem(key, JSON.stringify(next));
  };
  return { ticked, toggle };
}

/** My Assignment (FR-11.5, Style Guide §8): station, times, team, keys and bring list. */
export function AssignmentDisplay({ assignment: a }: { assignment: MyAssignment }) {
  const { station: s, event } = a;
  const tz = event.timeZone;
  const map = mapLink(s);
  const bring = useBringList(a.id);
  // Your hours, which may be part of the station's window.
  const sameDay = formatDay(a.startsAt, tz) === formatDay(a.endsAt, tz);
  const partial = a.startsAt !== s.opensAt || a.endsAt !== s.closesAt;
  // FR-13.3: reports open on event day, in the event's time zone.
  const [today] = useState(() => utcToZoned(new Date().toISOString(), tz).slice(0, 10));
  const reportable = event.status !== 'cancelled' && today >= event.startDate;

  return (
    <div className="flex flex-col gap-4">
      <section aria-label={`Assignment: ${event.name}`} className="lcd flex flex-col gap-3 p-4">
        <p className="font-readout text-sm text-label uppercase">My assignment · {event.name}</p>
        <h2 className="font-display text-[26px] leading-tight font-bold tracking-[0.04em] uppercase">
          {String(s.number).padStart(2, '0')} · {s.name}
        </h2>
        {s.isNetControl && <p className="label-caps">Net Control</p>}
        <p className="readout-glow font-readout text-[40px] leading-none text-accent-text">
          <span className="sr-only">Your hours: </span>
          {formatTime(a.startsAt, tz)}–
          {!sameDay && <span className="text-2xl">{formatDay(a.endsAt, tz)} </span>}
          {formatTime(a.endsAt, tz)}
        </p>
        {partial && (
          <p className="font-readout text-sm">
            Station open {formatOpenHours(s.opensAt, s.closesAt, tz)}
          </p>
        )}
        <p className="flex justify-between font-readout text-sm text-label uppercase">
          <span>
            {formatDay(a.startsAt, tz)} {a.startsAt.slice(0, 4)} ·{' '}
            {timeZoneAbbreviation(tz, s.opensAt.slice(0, 10))}
          </span>
          <span>{countdown(a.startsAt, a.endsAt)}</span>
        </p>
        {s.location && <p>{s.location}</p>}
        <p className="flex flex-wrap items-center gap-3 font-readout text-sm text-label uppercase">
          Team <SlotMeter filled={a.filled} needed={s.slots} />
        </p>
        {s.notes && <p className="whitespace-pre-line text-text-soft">{s.notes}</p>}
      </section>

      <nav aria-label="Assignment actions" className="grid grid-cols-2 gap-2">
        {map ? (
          <FunctionKey fkey="F1" label="Directions" href={map} />
        ) : (
          <FunctionKey
            fkey="F1"
            label="Directions"
            disabledReason="No map location for this station."
          />
        )}
        <FunctionKey fkey="F2" label="Station docs" to={`/events/${event.id}/documentation`} />
        <FunctionKey fkey="F3" label="My team" to={`/events/${event.id}/team`} />
        {reportable ? (
          <FunctionKey fkey="F4" label="Submit AAR" to={`/events/${event.id}/reports`} />
        ) : (
          <FunctionKey fkey="F4" label="Submit AAR" disabledReason="Available on event day." />
        )}
      </nav>

      {s.requiredGear.length > 0 && (
        <section aria-labelledby={`bring-${a.id}`} className="flex flex-col gap-2">
          <h3 id={`bring-${a.id}`} className="label-caps">
            Bring · required for this station
          </h3>
          <ul className="flex flex-col gap-2">
            {s.requiredGear.map((g) => {
              const id = `bring-${a.id}-${g.categoryId}`;
              return (
                <li key={g.categoryId}>
                  <label
                    htmlFor={id}
                    className="flex min-h-12 cursor-pointer items-center gap-3 rounded border border-line-subtle bg-panel px-3"
                  >
                    <input
                      id={id}
                      type="checkbox"
                      checked={bring.ticked.includes(g.categoryId)}
                      onChange={() => bring.toggle(g.categoryId)}
                      className="focus-ring size-5 accent-[var(--ro-accent-fill)]"
                    />
                    {g.icon && <GearIcon name={g.icon} size={24} />}
                    <span>
                      {g.categoryName}
                      {g.quantity > 1 && ` ×${g.quantity}`}
                      {g.notes && <span className="block text-sm text-text-soft">{g.notes}</span>}
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
          <p className="text-xs text-text-soft">Ticks are only saved on this device.</p>
        </section>
      )}
    </div>
  );
}
