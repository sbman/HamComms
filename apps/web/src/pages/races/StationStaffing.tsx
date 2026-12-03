import type { AssignmentCandidate, StaffedStation } from '@raceorg/shared';
import { useEffect, useRef, useState } from 'react';
import {
  DisplayField,
  FormMessage,
  GearIcon,
  LoadingState,
  ErrorState,
  Select,
  SlotMeter,
  StatusTag,
} from '../../components/ui/index.ts';
import { ApiError } from '../../lib/api.ts';
import { formatOpenHours } from '../../lib/format.ts';
import { useCandidates, useStaffingActions, withWarnings } from '../../lib/staffing.ts';
import { levelOf, stationLabel } from './coverage-utils.ts';

const smallKey =
  'focus-ring key-face h-11 px-3 font-display text-xs font-semibold tracking-[0.08em] uppercase disabled:cursor-not-allowed disabled:opacity-50';

const ordinal = (n: number) =>
  `${n}${['th', 'st', 'nd', 'rd'][n % 10 > 3 || Math.floor(n / 10) === 1 ? 0 : n % 10]}`;

function requestNote(c: AssignmentCandidate) {
  const r = c.request;
  if (!r) return 'No request';
  if (r.status === 'withdrawn') return 'Withdrew';
  if (r.availability === 'not_available') return 'Not available';
  const choice =
    r.rank !== null
      ? `${ordinal(r.rank)} choice`
      : r.anyStation
        ? 'Any station'
        : 'Requested other stations';
  return r.availability === 'maybe' ? `${choice} · Maybe` : choice;
}

function Contact({ phone, email }: { phone: string | null; email: string | null }) {
  if (!phone && !email) return null;
  return (
    <span className="flex flex-wrap gap-x-3 text-sm">
      {phone && (
        <a className="focus-ring text-accent-text underline" href={`tel:${phone}`}>
          {phone}
        </a>
      )}
      {email && (
        <a className="focus-ring break-all text-accent-text underline" href={`mailto:${email}`}>
          {email}
        </a>
      )}
    </span>
  );
}

/** One station's staffing: who's there, gear coverage, and who could be assigned (FR-11.2–11.4, FR-6.4, FR-6.5). */
export function StationStaffing({
  raceId,
  station,
  stations,
  timeZone,
  canManage,
  onClose,
}: {
  raceId: string;
  station: StaffedStation;
  stations: StaffedStation[];
  timeZone: string;
  canManage: boolean;
  onClose: () => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const actions = useStaffingActions(raceId);
  const [message, setMessage] = useState<{ tone: 'error' | 'success'; text: string } | null>(null);
  const [filter, setFilter] = useState('');
  const [everyone, setEveryone] = useState(false);
  const full = station.assignments.length >= station.slots;
  const candidates = useCandidates(raceId, canManage && !full ? station.id : null);

  // The panel is keyed by station, so it starts fresh for each one; move focus to it.
  useEffect(() => {
    heading.current?.focus();
  }, []);

  const run = async (change: () => Promise<boolean>, success: string) => {
    setMessage(null);
    try {
      if (await change()) setMessage({ tone: 'success', text: success });
    } catch (error) {
      setMessage({
        tone: 'error',
        text: error instanceof ApiError ? error.message : 'That change could not be saved.',
      });
    }
  };

  const shown = (candidates.data ?? []).filter((c) => {
    if (c.assignedHere) return false;
    const text = `${c.fullName} ${c.callsign ?? ''}`.toLowerCase();
    if (filter) return text.includes(filter.toLowerCase());
    return (
      everyone ||
      (c.request && c.request.status !== 'withdrawn' && c.request.availability !== 'not_available')
    );
  });

  return (
    <section aria-labelledby="station-staffing-heading" className="lcd flex flex-col gap-5 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-2">
          <h2
            id="station-staffing-heading"
            ref={heading}
            tabIndex={-1}
            className="font-display text-xl font-bold tracking-[0.04em] text-accent-text uppercase outline-none"
          >
            {stationLabel(station)}
          </h2>
          <p className="font-readout">
            {formatOpenHours(station.opensAt, station.closesAt, timeZone)}
          </p>
          <span className="flex flex-wrap items-center gap-3">
            <SlotMeter filled={station.assignments.length} needed={station.slots} />
            <StatusTag
              status={levelOf(station)}
              missing={station.slots - station.assignments.length}
            />
          </span>
        </div>
        <button type="button" className={smallKey} onClick={onClose}>
          Close <span className="sr-only">{stationLabel(station)}</span>
        </button>
      </div>
      {message && <FormMessage tone={message.tone}>{message.text}</FormMessage>}

      <div className="flex flex-col gap-2">
        <h3 className="label-caps">Assigned</h3>
        {station.assignments.length === 0 ? (
          <p className="text-text-soft">Nobody yet.</p>
        ) : (
          <ul aria-label={`Assigned to ${station.name}`} className="flex flex-col gap-2">
            {station.assignments.map((a) => (
              <li
                key={a.id}
                className="flex flex-wrap items-center gap-3 border-b border-line-subtle pb-2"
              >
                <span className="flex min-w-48 flex-1 flex-col">
                  <span>
                    {a.fullName}
                    {a.callsign && (
                      <span className="ml-2 font-readout text-accent-text">{a.callsign}</span>
                    )}
                  </span>
                  <Contact phone={a.phone} email={a.email} />
                </span>
                {canManage && (
                  <span className="flex flex-wrap items-end gap-2">
                    <MoveControl
                      name={a.fullName}
                      options={stations.filter(
                        (s) => s.id !== station.id && s.assignments.length < s.slots,
                      )}
                      onMove={(stationId) =>
                        run(
                          () =>
                            withWarnings((confirmWarnings) =>
                              actions.move.mutateAsync({ id: a.id, stationId, confirmWarnings }),
                            ),
                          `${a.fullName} moved.`,
                        )
                      }
                    />
                    <button
                      type="button"
                      className={`${smallKey} text-alert`}
                      onClick={() => {
                        if (
                          window.confirm(
                            `Remove ${a.fullName} from ${station.name}? They'll get an email.`,
                          )
                        )
                          void run(async () => {
                            await actions.remove.mutateAsync(a.id);
                            return true;
                          }, `${a.fullName} removed.`);
                      }}
                    >
                      Remove <span className="sr-only">{a.fullName}</span>
                    </button>
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      {station.gearCoverage.length > 0 && (
        <div className="flex flex-col gap-2">
          <h3 className="label-caps">Required gear</h3>
          <ul aria-label={`Required gear for ${station.name}`} className="flex flex-col gap-1">
            {station.gearCoverage.map((g) => {
              const short = g.required - g.offered;
              return (
                <li key={g.categoryId} className="flex flex-wrap items-center gap-2">
                  {g.icon && <GearIcon name={g.icon} size={20} />}
                  <span>{g.categoryName}</span>
                  <span className="font-readout">
                    {Math.min(g.offered, g.required)} of {g.required} offered
                  </span>
                  {short > 0 && (
                    <span className="font-readout text-sm text-alert uppercase">Short {short}</span>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {canManage &&
        (full ? (
          <p className="text-text-soft">This station is fully staffed.</p>
        ) : (
          <div className="flex flex-col gap-3">
            <h3 className="label-caps">Assign an operator</h3>
            <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
              <DisplayField
                label="Find an operator"
                hint="Name or callsign. Without a search, only people who requested this race are listed."
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                autoComplete="off"
              />
              {!filter && (
                <button
                  type="button"
                  className={smallKey}
                  aria-pressed={everyone}
                  onClick={() => setEveryone(!everyone)}
                >
                  Show everyone
                </button>
              )}
            </div>
            {candidates.isPending ? (
              <LoadingState label="Loading operators" />
            ) : candidates.isError ? (
              <ErrorState
                message="Couldn't load operators."
                onRetry={() => void candidates.refetch()}
              />
            ) : shown.length === 0 ? (
              <p className="text-text-soft">
                {filter
                  ? 'Nobody matches that search.'
                  : 'No open requests. Search, or show everyone.'}
              </p>
            ) : (
              <ul aria-label="Operators who could be assigned" className="flex flex-col gap-2">
                {shown.slice(0, 40).map((c) => (
                  <li
                    key={c.userId}
                    className="flex flex-wrap items-start gap-3 rounded border border-line-subtle p-3"
                  >
                    <span className="flex min-w-48 flex-1 flex-col gap-1">
                      <span>
                        {c.fullName}
                        {c.callsign && (
                          <span className="ml-2 font-readout text-accent-text">{c.callsign}</span>
                        )}
                      </span>
                      <span className="label-caps">{requestNote(c)}</span>
                      {c.gearMatches.length > 0 && (
                        <span className="text-sm">Offers: {c.gearMatches.join(', ')}</span>
                      )}
                      {c.warnings.map((w) => (
                        <span key={w.kind + w.message} className="text-sm text-alert">
                          <span aria-hidden="true">⚠ </span>
                          {w.message}
                        </span>
                      ))}
                    </span>
                    <button
                      type="button"
                      className={`${smallKey} border-accent-fill`}
                      disabled={actions.assign.isPending}
                      onClick={() =>
                        void run(
                          () =>
                            withWarnings((confirmWarnings) =>
                              actions.assign.mutateAsync({
                                stationId: station.id,
                                userId: c.userId,
                                confirmWarnings,
                              }),
                            ),
                          `${c.fullName} assigned.`,
                        )
                      }
                    >
                      Assign <span className="sr-only">{c.fullName}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ))}
    </section>
  );
}

function MoveControl({
  name,
  options,
  onMove,
}: {
  name: string;
  options: StaffedStation[];
  onMove: (stationId: string) => Promise<unknown>;
}) {
  const [target, setTarget] = useState('');
  if (options.length === 0) return null;
  return (
    <span className="flex items-end gap-2">
      <Select
        label={`Move ${name} to`}
        value={target}
        onChange={(e) => setTarget(e.target.value)}
        options={[
          { value: '', label: 'Choose a station' },
          ...options.map((s) => ({ value: s.id, label: stationLabel(s) })),
        ]}
        className="h-11"
      />
      <button
        type="button"
        disabled={!target}
        className={smallKey}
        onClick={() => void onMove(target).then(() => setTarget(''))}
      >
        Move <span className="sr-only">{name}</span>
      </button>
    </span>
  );
}
