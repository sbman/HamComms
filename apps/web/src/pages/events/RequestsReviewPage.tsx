import { zodResolver } from '@hookform/resolvers/zod';
import {
  AVAILABILITY_LABELS,
  MESSAGE_AUDIENCE_LABELS,
  eventMessageSchema,
  REQUEST_STATUS_LABELS,
  type RequestReview,
  type RequestStatus,
  type StaffedStation,
} from '@hamcomms/shared';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import {
  Button,
  DisplayField,
  EmptyState,
  ErrorState,
  FormMessage,
  GearIcon,
  LoadingState,
  Panel,
  Select,
  TextAreaField,
} from '../../components/ui/index.ts';
import { ApiError } from '../../lib/api.ts';
import { applyServerErrors } from '../../lib/auth.ts';
import { formatOpenHours } from '../../lib/format.ts';
import {
  useStaffing,
  useStaffingActions,
  withWarnings,
  type EventMessage,
} from '../../lib/staffing.ts';
import { RequestStatusTag } from '../requests/request-parts.tsx';
import { stationLabel } from './coverage-utils.ts';
import { useCurrentEvent } from './event-context.ts';
import { Section } from './event-parts.tsx';

const smallKey =
  'focus-ring key-face h-11 px-3 font-display text-xs font-semibold tracking-[0.08em] uppercase disabled:cursor-not-allowed disabled:opacity-50';

const GROUPS: RequestStatus[] = ['pending', 'assigned', 'not_assigned', 'withdrawn'];

/** Every request for the event, for review and quick assignment (FR-11.1, FR-11.7). */
export function RequestsReviewPage() {
  const event = useCurrentEvent();
  const staffing = useStaffing(event.id);
  const actions = useStaffingActions(event.id);
  const [message, setMessage] = useState<{ tone: 'error' | 'success'; text: string } | null>(null);
  const [writing, setWriting] = useState(false);

  if (staffing.isPending) return <LoadingState />;
  if (staffing.isError)
    return (
      <ErrorState message="Couldn't load the requests." onRetry={() => void staffing.refetch()} />
    );
  const requests = staffing.data.requests ?? [];
  const stations = staffing.data.stations;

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

  return (
    <div className="flex max-w-4xl flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-text-soft">
          {requests.filter((r) => r.status === 'pending').length} pending of {requests.length}{' '}
          {requests.length === 1 ? 'request' : 'requests'}. Staff stations from Coverage, or assign
          a requested station here.
        </p>
        {!writing && (
          <Button variant="secondary" onClick={() => setWriting(true)}>
            Email operators
          </Button>
        )}
      </div>
      {writing && (
        <MessageForm
          onCancel={() => setWriting(false)}
          onSend={async (input) => {
            const { sent } = await actions.message.mutateAsync(input);
            setWriting(false);
            setMessage({
              tone: 'success',
              text: `Message sent to ${sent} ${sent === 1 ? 'person' : 'people'}.`,
            });
          }}
        />
      )}
      {message && <FormMessage tone={message.tone}>{message.text}</FormMessage>}

      {requests.length === 0 ? (
        <EmptyState title="No requests yet">
          Requests appear here as operators send them.
        </EmptyState>
      ) : (
        GROUPS.map((status) => {
          const group = requests.filter((r) => r.status === status);
          if (group.length === 0) return null;
          return (
            <Section key={status} title={`${REQUEST_STATUS_LABELS[status]} (${group.length})`}>
              <ul className="flex flex-col gap-3">
                {group.map((r) => (
                  <RequestCard
                    key={r.id}
                    request={r}
                    stations={stations}
                    timeZone={event.timeZone}
                    busy={actions.assign.isPending || actions.decide.isPending}
                    onAssign={(station) =>
                      run(
                        () =>
                          withWarnings((confirmWarnings) =>
                            actions.assign.mutateAsync({
                              stationId: station.id,
                              userId: r.userId,
                              confirmWarnings,
                            }),
                          ),
                        `${r.fullName} assigned to ${station.name}.`,
                      )
                    }
                    onDecide={(next) =>
                      run(
                        async () => {
                          await actions.decide.mutateAsync({ id: r.id, status: next });
                          return true;
                        },
                        next === 'not_assigned'
                          ? `${r.fullName} marked not assigned.`
                          : `${r.fullName} back to pending.`,
                      )
                    }
                  />
                ))}
              </ul>
            </Section>
          );
        })
      )}
    </div>
  );
}

function RequestCard({
  request: r,
  stations,
  timeZone,
  busy,
  onAssign,
  onDecide,
}: {
  request: RequestReview;
  stations: StaffedStation[];
  timeZone: string;
  busy: boolean;
  onAssign: (station: StaffedStation) => void;
  onDecide: (status: 'not_assigned' | 'pending') => void;
}) {
  const assignedTo = stations.filter((s) => r.assignedStationIds.includes(s.id));
  const declined = r.availability === 'not_available';
  const choices = r.stations
    .map((c) => stations.find((s) => s.id === c.id))
    .filter((s): s is StaffedStation => Boolean(s));
  const open = r.status === 'pending' || r.status === 'not_assigned';

  return (
    <Panel variant="item" as="li">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex flex-col">
          <h3 className="font-display text-lg font-bold tracking-[0.04em] uppercase">
            {r.fullName}
            {r.callsign && <span className="ml-2 font-readout text-accent-text">{r.callsign}</span>}
          </h3>
          <span className="flex flex-wrap gap-x-3 text-sm">
            {r.phone && (
              <a
                className="focus-ring inline-flex min-h-6 items-center text-accent-text underline"
                href={`tel:${r.phone}`}
              >
                {r.phone}
              </a>
            )}
            {r.email && (
              <a
                className="focus-ring inline-flex min-h-6 items-center break-all text-accent-text underline"
                href={`mailto:${r.email}`}
              >
                {r.email}
              </a>
            )}
          </span>
        </div>
        <RequestStatusTag status={r.status} availability={r.availability} />
      </div>
      <dl className="grid gap-2 sm:grid-cols-[9rem_1fr]">
        <dt className="label-caps">Availability</dt>
        <dd>
          {AVAILABILITY_LABELS[r.availability]}
          {r.availableFrom &&
            r.availableUntil &&
            `, only ${formatOpenHours(r.availableFrom, r.availableUntil, timeZone)}`}
        </dd>
        {!declined && (
          <>
            <dt className="label-caps">Stations</dt>
            <dd>
              {r.stations.length === 0
                ? 'Any station'
                : `${r.stations.map((s, i) => `${i + 1}. ${stationLabel(s)}`).join(', ')}${r.anyStation ? ', then any station' : ''}`}
            </dd>
            <dt className="label-caps">Gear offered</dt>
            <dd>
              {r.gear.length === 0 ? (
                'None'
              ) : (
                <ul className="flex flex-wrap gap-x-4 gap-y-1">
                  {r.gear.map((g) => (
                    <li key={g.id} className="flex items-center gap-1.5">
                      {g.icon && <GearIcon name={g.icon} size={20} />}
                      {g.description}
                      {g.quantity > 1 && ` ×${g.quantity}`}
                    </li>
                  ))}
                </ul>
              )}
            </dd>
          </>
        )}
        {r.notes && (
          <>
            <dt className="label-caps">Notes</dt>
            <dd className="whitespace-pre-line">{r.notes}</dd>
          </>
        )}
        {assignedTo.length > 0 && (
          <>
            <dt className="label-caps">Assigned to</dt>
            <dd>{assignedTo.map(stationLabel).join(', ')}</dd>
          </>
        )}
      </dl>
      {open && (
        <div className="flex flex-wrap gap-2">
          {!declined &&
            choices
              .filter((s) => s.assignments.length < s.slots)
              .map((s) => (
                <button
                  key={s.id}
                  type="button"
                  disabled={busy}
                  className={`${smallKey} border-accent-fill`}
                  onClick={() => onAssign(s)}
                >
                  Assign to {stationLabel(s)} <span className="sr-only">({r.fullName})</span>
                </button>
              ))}
          {r.status === 'pending' ? (
            <button
              type="button"
              disabled={busy}
              className={smallKey}
              onClick={() => onDecide('not_assigned')}
            >
              Not needed <span className="sr-only">({r.fullName})</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={busy}
              className={smallKey}
              onClick={() => onDecide('pending')}
            >
              Back to pending <span className="sr-only">({r.fullName})</span>
            </button>
          )}
        </div>
      )}
    </Panel>
  );
}

type MessageFormInput = z.input<typeof eventMessageSchema>;

/** FR-11.7: email everyone assigned, or everyone who requested. */
function MessageForm({
  onSend,
  onCancel,
}: {
  onSend: (input: EventMessage) => Promise<unknown>;
  onCancel: () => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const form = useForm<MessageFormInput, unknown, z.output<typeof eventMessageSchema>>({
    resolver: zodResolver(eventMessageSchema),
    defaultValues: { audience: 'assigned', subject: '', body: '' },
  });
  const { errors, isSubmitting } = form.formState;
  return (
    <Panel as="div">
      <form
        noValidate
        aria-label="Email operators"
        className="flex flex-col gap-4"
        onSubmit={form.handleSubmit(async (values) => {
          setError(null);
          try {
            await onSend(values);
          } catch (e) {
            setError(applyServerErrors(e, form.setError));
          }
        })}
      >
        {error && <FormMessage tone="error">{error}</FormMessage>}
        <Select
          label="Send to"
          options={Object.entries(MESSAGE_AUDIENCE_LABELS).map(([value, label]) => ({
            value,
            label,
          }))}
          error={errors.audience?.message}
          {...form.register('audience')}
        />
        <DisplayField
          label="Subject"
          error={errors.subject?.message}
          {...form.register('subject')}
        />
        <TextAreaField
          label="Message"
          hint="Sent by email from HamComms; replies come to you."
          rows={6}
          error={errors.body?.message}
          {...form.register('body')}
        />
        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={isSubmitting}>
            Send
          </Button>
          <Button variant="secondary" onClick={onCancel}>
            Cancel
          </Button>
        </div>
      </form>
    </Panel>
  );
}
