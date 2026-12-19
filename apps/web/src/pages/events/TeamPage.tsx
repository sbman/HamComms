import { ATTENDANCE, ATTENDANCE_LABELS } from '@hamcomms/shared';
import { HelperDetails, NotOnHamComms } from './event-parts.tsx';
import { useState } from 'react';
import {
  Button,
  EmptyState,
  ErrorState,
  FormMessage,
  LoadingState,
  Panel,
  SlotMeter,
} from '../../components/ui/index.ts';
import { ApiError } from '../../lib/api.ts';
import { useAttendance } from '../../lib/history.ts';
import { useSession } from '../../lib/auth.ts';
import { formatOpenHours, formatTime } from '../../lib/format.ts';
import { useTeam } from '../../lib/staffing.ts';
import { stationLabel } from './coverage-utils.ts';
import { useCurrentEvent } from './event-context.ts';

/**
 * The event team (FR-10.3): who is at each station. Phone numbers and email
 * addresses appear only for people who share them, or when the viewer may
 * always see them (event managers).
 */
export function TeamPage() {
  const event = useCurrentEvent();
  const team = useTeam(event.id);
  const { data: user } = useSession();
  const attendance = useAttendance(event.id);
  const [now] = useState(() => Date.now());
  const [message, setMessage] = useState<{ tone: 'error' | 'success'; text: string } | null>(null);
  const canMark = event.permissions.manage;

  if (team.isPending) return <LoadingState />;
  if (team.isError)
    return <ErrorState message="Couldn't load the team." onRetry={() => void team.refetch()} />;
  const stations = team.data.stations.filter((s) => s.members.length > 0);
  if (stations.length === 0)
    return (
      <EmptyState title="Nobody assigned yet">
        The team appears here as stations are staffed.
      </EmptyState>
    );

  const started = (m: { startsAt: string }) => Date.parse(m.startsAt) <= now;
  const unmarked = stations.flatMap((s) => s.members).filter((m) => started(m) && !m.attendance);
  const fail = (e: unknown) =>
    setMessage({
      tone: 'error',
      text: e instanceof ApiError ? e.message : 'Attendance could not be saved.',
    });

  return (
    <div className="flex max-w-3xl flex-col gap-4">
      <p className="text-text-soft">
        Contact details are shown for people who chose to share them.
      </p>
      {canMark && unmarked.length > 0 && (
        <div className="flex flex-wrap items-center gap-3">
          <Button
            variant="secondary"
            disabled={attendance.allWorked.isPending}
            onClick={() =>
              attendance.allWorked.mutate(undefined, {
                onSuccess: ({ marked }) =>
                  setMessage({ tone: 'success', text: `${marked} marked as worked.` }),
                onError: fail,
              })
            }
          >
            Mark everyone worked
          </Button>
          <p className="text-sm text-text-soft">
            After the event, mark who worked (FR-14.4). No-shows don’t go into history.
          </p>
        </div>
      )}
      {message && <FormMessage tone={message.tone}>{message.text}</FormMessage>}
      <ul aria-label="Event team" className="flex flex-col gap-3">
        {stations.map((s) => (
          <Panel
            key={s.id}
            as="li"
            heading={stationLabel(s)}
            action={<SlotMeter filled={s.members.length} needed={s.slots} />}
          >
            <p className="font-readout text-sm">
              {formatOpenHours(s.opensAt, s.closesAt, event.timeZone)}
            </p>
            <ul aria-label={`Team at ${s.name}`} className="flex flex-col gap-2">
              {s.members.map((m) => (
                <li key={m.assignmentId} className="flex flex-col border-t border-line-subtle pt-2">
                  <span>
                    {m.fullName}
                    {m.callsign && (
                      <span className="ml-2 font-readout text-accent-text">{m.callsign}</span>
                    )}
                    {m.userId === user?.id && <span className="label-caps ml-2">You</span>}
                    {m.helper && (
                      <>
                        {' '}
                        <NotOnHamComms />
                      </>
                    )}
                  </span>
                  <HelperDetails helper={m.helper} />
                  <span className="font-readout text-sm">
                    {formatTime(m.startsAt, event.timeZone)}–{formatTime(m.endsAt, event.timeZone)}
                  </span>
                  {canMark && started(m) && (
                    <span
                      role="group"
                      aria-label={`Attendance for ${m.fullName}`}
                      className="mt-1 flex flex-wrap gap-2"
                    >
                      {ATTENDANCE.map((value) => (
                        <button
                          key={value}
                          type="button"
                          aria-pressed={m.attendance === value}
                          className={`focus-ring key-face h-11 px-3 font-display text-xs font-semibold tracking-[0.08em] uppercase ${m.attendance === value ? 'border-accent-fill text-accent-text' : ''}`}
                          onClick={() =>
                            attendance.mark.mutate(
                              {
                                assignmentId: m.assignmentId,
                                attendance: m.attendance === value ? null : value,
                              },
                              { onError: fail },
                            )
                          }
                        >
                          {ATTENDANCE_LABELS[value]}
                        </button>
                      ))}
                    </span>
                  )}
                  <span className="flex flex-wrap gap-x-4 text-sm">
                    {m.phone && (
                      <a
                        className="focus-ring inline-flex min-h-6 items-center text-accent-text underline"
                        href={`tel:${m.phone}`}
                      >
                        {m.phone}
                      </a>
                    )}
                    {m.email && (
                      <a
                        className="focus-ring inline-flex min-h-6 items-center break-all text-accent-text underline"
                        href={`mailto:${m.email}`}
                      >
                        {m.email}
                      </a>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          </Panel>
        ))}
      </ul>
    </div>
  );
}
