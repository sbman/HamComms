import {
  utcToZoned,
  zonedToUtc,
  type AssignmentCandidate,
  type StaffAssignment,
  type StaffedStation,
} from '@hamcomms/shared';
import { useEffect, useRef, useState } from 'react';
import {
  DisplayField,
  ErrorState,
  FormMessage,
  GearIcon,
  LoadingState,
  Select,
  StatusTag,
} from '../../components/ui/index.ts';
import { ApiError } from '../../lib/api.ts';
import { useSession } from '../../lib/auth.ts';
import { formatOpenHours, formatTime } from '../../lib/format.ts';
import { useCandidates, useStaffingActions, withWarnings } from '../../lib/staffing.ts';
import { gapsOf, levelOf, stationLabel } from './coverage-utils.ts';
import { HelperDetails, NotOnHamComms } from './event-parts.tsx';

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
        <a
          className="focus-ring inline-flex min-h-6 items-center text-accent-text underline"
          href={`tel:${phone}`}
        >
          {phone}
        </a>
      )}
      {email && (
        <a
          className="focus-ring inline-flex min-h-6 items-center break-all text-accent-text underline"
          href={`mailto:${email}`}
        >
          {email}
        </a>
      )}
    </span>
  );
}

const iso = (ms: number) => new Date(ms).toISOString();
/** "07:00–14:00" in event time. */
const hoursText = (from: string, until: string, timeZone: string) =>
  `${formatTime(from, timeZone)}–${formatTime(until, timeZone)}`;

/** Two event-time fields for a shift's hours. */
function HoursFields({
  idPrefix,
  from,
  until,
  onChange,
  error,
}: {
  idPrefix: string;
  from: string;
  until: string;
  onChange: (from: string, until: string) => void;
  error?: string;
}) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <DisplayField
        id={`${idPrefix}-from`}
        label="From"
        type="datetime-local"
        value={from}
        onChange={(e) => onChange(e.target.value, until)}
      />
      <DisplayField
        id={`${idPrefix}-until`}
        label="Until"
        type="datetime-local"
        value={until}
        error={error}
        onChange={(e) => onChange(from, e.target.value)}
      />
    </div>
  );
}

/**
 * One station's staffing (FR-11.2–11.4, FR-6.4, FR-6.5): who's on duty and
 * when, the times still needed, gear coverage, and who could fill a gap. Each
 * candidate's hours are the hours chosen, cut to what they said they can work.
 */
export function StationStaffing({
  eventId,
  station,
  stations,
  timeZone,
  canManage,
  onClose,
}: {
  eventId: string;
  station: StaffedStation;
  stations: StaffedStation[];
  timeZone: string;
  canManage: boolean;
  onClose: () => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const actions = useStaffingActions(eventId);
  const session = useSession();
  const [message, setMessage] = useState<{ tone: 'error' | 'success'; text: string } | null>(null);
  const [filter, setFilter] = useState('');
  const [everyone, setEveryone] = useState(false);
  const gaps = gapsOf(station);
  const local = (ms: number) => utcToZoned(iso(ms), timeZone);
  const [picked, setPicked] = useState<{ from: string; until: string } | null>(null);
  // Until the manager picks other hours, fill the first gap (it moves as gaps are filled).
  const firstGap = gaps[0];
  const hours =
    picked ??
    (firstGap
      ? { from: local(firstGap.from), until: local(firstGap.until) }
      : {
          from: utcToZoned(station.opensAt, timeZone),
          until: utcToZoned(station.closesAt, timeZone),
        });
  const validHours = Boolean(hours.from && hours.until && hours.until > hours.from);
  const query = validHours
    ? {
        from: zonedToUtc(hours.from, timeZone).toISOString(),
        until: zonedToUtc(hours.until, timeZone).toISOString(),
      }
    : null;
  // FR-11.15: a full station can still be overstaffed, so candidates load either way.
  const candidates = useCandidates(eventId, canManage ? station.id : null, query);

  // The panel is keyed by station, so it starts fresh for each one; move focus to it.
  useEffect(() => {
    heading.current?.focus();
  }, []);

  const run = async (change: () => Promise<boolean>, success: string) => {
    setMessage(null);
    try {
      if (await change()) {
        setMessage({ tone: 'success', text: success });
        setPicked(null);
      }
    } catch (error) {
      setMessage({
        tone: 'error',
        text: error instanceof ApiError ? error.message : 'That change could not be saved.',
      });
    }
  };

  /** Assigns a member for their suggested hours (or the hours asked about), confirming any warnings. */
  const assignCandidate = (c: AssignmentCandidate, success: (hours: string) => string) => {
    if (!query) return;
    const from = c.suggested?.startsAt ?? query.from;
    const until = c.suggested?.endsAt ?? query.until;
    void run(
      () =>
        withWarnings((confirmWarnings) =>
          actions.assign.mutateAsync({
            stationId: station.id,
            userId: c.userId,
            startsAt: utcToZoned(from, timeZone),
            endsAt: utcToZoned(until, timeZone),
            confirmWarnings,
          }),
        ),
      success(hoursText(from, until, timeZone)),
    );
  };
  // Event managers can always be assigned to their own events (FR-11.2, FR-11.14).
  const me = candidates.data?.candidates.find((c) => c.userId === session.data?.id) ?? null;
  const myClashes = me?.warnings.filter((w) => w.kind === 'overlap') ?? [];

  const shownHelpers = (candidates.data?.helpers ?? []).filter(
    (h) =>
      !h.assignedHere &&
      (!filter || `${h.fullName} ${h.callsign ?? ''}`.toLowerCase().includes(filter.toLowerCase())),
  );
  const shown = (candidates.data?.candidates ?? []).filter((c) => {
    if (c.assignedHere) return false;
    const text = `${c.fullName} ${c.callsign ?? ''}`.toLowerCase();
    if (filter) return text.includes(filter.toLowerCase());
    return (
      everyone ||
      (c.request && c.request.status !== 'withdrawn' && c.request.availability !== 'not_available')
    );
  });

  return (
    <section
      aria-labelledby="station-staffing-heading"
      className="lcd flex flex-col gap-5 p-4 sm:p-5"
    >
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
            {formatOpenHours(station.opensAt, station.closesAt, timeZone)} · {station.slots}{' '}
            {station.slots === 1 ? 'operator' : 'operators'} at a time
          </p>
          <span>
            <StatusTag status={levelOf(station)} />
          </span>
        </div>
        <button type="button" className={smallKey} onClick={onClose}>
          Close <span className="sr-only">{stationLabel(station)}</span>
        </button>
      </div>
      {message && <FormMessage tone={message.tone}>{message.text}</FormMessage>}

      <div className="flex flex-col gap-2">
        <h3 className="label-caps">Still needed</h3>
        {gaps.length === 0 ? (
          <p>Fully staffed for all its hours.</p>
        ) : (
          <ul
            aria-label={`Times ${station.name} still needs operators`}
            className="flex flex-wrap gap-2"
          >
            {gaps.map((g) => {
              const text = hoursText(iso(g.from), iso(g.until), timeZone);
              const chosen = hours.from === local(g.from) && hours.until === local(g.until);
              return (
                <li key={g.from}>
                  <button
                    type="button"
                    aria-pressed={canManage ? chosen : undefined}
                    disabled={!canManage}
                    className={`focus-ring rounded-[3px] border border-alert px-2 py-1 font-readout text-sm ${chosen ? 'bg-panel' : ''}`}
                    onClick={() => setPicked({ from: local(g.from), until: local(g.until) })}
                  >
                    {text}
                    {station.slots > 1 && ` · ${g.missing} more`}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div className="flex flex-col gap-2">
        <h3 className="label-caps">On duty</h3>
        {station.assignments.length === 0 ? (
          <p className="text-text-soft">Nobody yet.</p>
        ) : (
          <ul aria-label={`Assigned to ${station.name}`} className="flex flex-col gap-2">
            {station.assignments.map((a) => (
              <AssignedRow
                key={a.id}
                assignment={a}
                station={station}
                stations={stations}
                timeZone={timeZone}
                canManage={canManage}
                onChangeHours={(startsAt, endsAt) =>
                  run(
                    () =>
                      withWarnings((confirmWarnings) =>
                        actions.move.mutateAsync({
                          id: a.id,
                          stationId: station.id,
                          startsAt,
                          endsAt,
                          confirmWarnings,
                        }),
                      ),
                    `${a.fullName}’s hours changed.`,
                  )
                }
                onMove={(stationId) =>
                  run(
                    () =>
                      withWarnings((confirmWarnings) =>
                        actions.move.mutateAsync({ id: a.id, stationId, confirmWarnings }),
                      ),
                    `${a.fullName} moved.`,
                  )
                }
                onRemove={() => {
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
              />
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

      {canManage && (
        <div className="flex flex-col gap-3">
          <h3 className="label-caps">Assign an operator</h3>
          {gaps.length === 0 && (
            <p className="text-sm text-text-soft">
              {station.name} is fully staffed. Anyone you assign now overstaffs it, after you
              confirm.
            </p>
          )}
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-2 text-sm text-text-soft">
              Hours to fill (event time). Each person gets these hours, cut to what they said they
              can work.
            </legend>
            <HoursFields
              idPrefix={`fill-${station.id}`}
              from={hours.from}
              until={hours.until}
              onChange={(from, until) => setPicked({ from, until })}
              error={validHours ? undefined : 'The end must be after the start.'}
            />
          </fieldset>
          {me && !me.assignedHere && (
            <div className="flex flex-col gap-2 rounded border border-line-subtle p-3">
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  className={`${smallKey} border-accent-fill`}
                  disabled={
                    myClashes.length > 0 ||
                    actions.assign.isPending ||
                    !query ||
                    candidates.isPlaceholderData
                  }
                  onClick={() => assignCandidate(me, (hours) => `You’re assigned, ${hours}.`)}
                >
                  Assign myself
                </button>
                {me.suggested && myClashes.length === 0 && (
                  <span className="font-readout text-sm">
                    Hours: {hoursText(me.suggested.startsAt, me.suggested.endsAt, timeZone)}
                  </span>
                )}
              </div>
              {myClashes.length > 0 ? (
                <p className="text-sm text-alert">
                  <span aria-hidden="true">⚠ </span>
                  You can’t take these hours: you’re already assigned elsewhere at the same time.{' '}
                  {myClashes.map((w) => w.message).join(' ')}
                </p>
              ) : (
                me.warnings.map((w) => (
                  <p key={w.kind + w.message} className="text-sm text-alert">
                    <span aria-hidden="true">⚠ </span>
                    {w.message}
                  </p>
                ))
              )}
            </div>
          )}
          <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
            <DisplayField
              label="Find an operator"
              hint="Name or callsign. Without a search, only people who requested this event are listed. You can also assign members of your groups; invite anyone else to the event first."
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
                Include my groups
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
          ) : shown.length === 0 && shownHelpers.length > 0 ? null : shown.length === 0 ? (
            <p className="text-text-soft">
              {filter
                ? 'Nobody matches that search.'
                : 'No open requests. Search, include your groups’ members, or invite people to the event.'}
            </p>
          ) : (
            <ul
              aria-label="Operators who could be assigned"
              aria-busy={candidates.isPlaceholderData}
              className="flex flex-col gap-2"
            >
              {shown.slice(0, 40).map((c) => {
                const shift = c.suggested;
                const partial =
                  shift && query && (shift.startsAt !== query.from || shift.endsAt !== query.until);
                return (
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
                      <span className="font-readout text-sm">
                        {shift
                          ? `Hours: ${hoursText(shift.startsAt, shift.endsAt, timeZone)}${partial ? ' (their availability)' : ''}`
                          : 'Not available during these hours'}
                      </span>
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
                      // While the list reloads for new hours, its suggestions are for the old ones.
                      disabled={actions.assign.isPending || !query || candidates.isPlaceholderData}
                      onClick={() =>
                        assignCandidate(c, (hours) => `${c.fullName} assigned, ${hours}.`)
                      }
                    >
                      Assign <span className="sr-only">{c.fullName}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          {shownHelpers.length > 0 && query && (
            <div className="flex flex-col gap-2">
              <h3 className="label-caps">Helpers not on HamComms</h3>
              <ul aria-label="Helpers who could be assigned" className="flex flex-col gap-2">
                {shownHelpers.slice(0, 40).map((h) => (
                  <li
                    key={h.helperId}
                    className="flex flex-wrap items-start gap-3 rounded border border-line-subtle p-3"
                  >
                    <span className="flex min-w-48 flex-1 flex-col gap-1">
                      <span>
                        {h.fullName}
                        {h.callsign && (
                          <span className="ml-2 font-readout text-accent-text">{h.callsign}</span>
                        )}{' '}
                        <NotOnHamComms />
                      </span>
                      {h.groupName && <span className="label-caps">{h.groupName}</span>}
                      <span className="font-readout text-sm">
                        Hours: {hoursText(query.from, query.until, timeZone)}
                      </span>
                      {h.gearMatches.length > 0 && (
                        <span className="text-sm">Brings: {h.gearMatches.join(', ')}</span>
                      )}
                      {h.warnings.map((w) => (
                        <span key={w.kind + w.message} className="text-sm text-alert">
                          <span aria-hidden="true">⚠ </span>
                          {w.message}
                        </span>
                      ))}
                    </span>
                    <button
                      type="button"
                      className={`${smallKey} border-accent-fill`}
                      disabled={actions.assign.isPending || candidates.isPlaceholderData}
                      onClick={() =>
                        void run(
                          () =>
                            withWarnings((confirmWarnings) =>
                              actions.assign.mutateAsync({
                                stationId: station.id,
                                helperId: h.helperId,
                                startsAt: utcToZoned(query.from, timeZone),
                                endsAt: utcToZoned(query.until, timeZone),
                                confirmWarnings,
                              }),
                            ),
                          `${h.fullName} assigned, ${hoursText(query.from, query.until, timeZone)}.`,
                        )
                      }
                    >
                      Assign <span className="sr-only">{h.fullName}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

function AssignedRow({
  assignment: a,
  station,
  stations,
  timeZone,
  canManage,
  onChangeHours,
  onMove,
  onRemove,
}: {
  assignment: StaffAssignment;
  station: StaffedStation;
  stations: StaffedStation[];
  timeZone: string;
  canManage: boolean;
  onChangeHours: (startsAt: string, endsAt: string) => Promise<unknown>;
  onMove: (stationId: string) => Promise<unknown>;
  onRemove: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [from, setFrom] = useState(utcToZoned(a.startsAt, timeZone));
  const [until, setUntil] = useState(utcToZoned(a.endsAt, timeZone));
  const whole = a.startsAt === station.opensAt && a.endsAt === station.closesAt;

  return (
    <li className="flex flex-col gap-2 border-b border-line-subtle pb-2">
      <div className="flex flex-wrap items-center gap-3">
        <span className="flex min-w-48 flex-1 flex-col">
          <span>
            {a.fullName}
            {a.callsign && <span className="ml-2 font-readout text-accent-text">{a.callsign}</span>}
            {a.helper && (
              <>
                {' '}
                <NotOnHamComms />
              </>
            )}
          </span>
          <span className="font-readout text-sm">
            {hoursText(a.startsAt, a.endsAt, timeZone)}
            {whole && ' (all hours)'}
          </span>
          <Contact phone={a.phone} email={a.email} />
          <HelperDetails helper={a.helper} />
        </span>
        {canManage && (
          <span className="flex flex-wrap items-end gap-2">
            <button
              type="button"
              className={smallKey}
              aria-expanded={editing}
              onClick={() => setEditing(!editing)}
            >
              Hours <span className="sr-only">for {a.fullName}</span>
            </button>
            <MoveControl
              name={a.fullName}
              options={stations.filter((s) => s.id !== station.id)}
              onMove={onMove}
            />
            <button type="button" className={`${smallKey} text-alert`} onClick={onRemove}>
              Remove <span className="sr-only">{a.fullName}</span>
            </button>
          </span>
        )}
      </div>
      {editing && (
        <form
          aria-label={`Hours for ${a.fullName}`}
          className="flex flex-col gap-3 rounded border border-line-subtle p-3"
          onSubmit={(e) => {
            e.preventDefault();
            void onChangeHours(from, until).then(() => setEditing(false));
          }}
        >
          <HoursFields
            idPrefix={`hours-${a.id}`}
            from={from}
            until={until}
            onChange={(f, u) => {
              setFrom(f);
              setUntil(u);
            }}
            error={until > from ? undefined : 'The end must be after the start.'}
          />
          <span className="flex gap-2">
            <button
              type="submit"
              className={`${smallKey} border-accent-fill`}
              disabled={!(until > from)}
            >
              Save hours
            </button>
            <button type="button" className={smallKey} onClick={() => setEditing(false)}>
              Cancel
            </button>
          </span>
        </form>
      )}
    </li>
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
