import { AVAILABILITY_LABELS, utcToZoned } from '@hamcomms/shared';
import { useState } from 'react';
import {
  Button,
  ErrorState,
  FormMessage,
  GearIcon,
  LoadingState,
} from '../../components/ui/index.ts';
import { ApiError } from '../../lib/api.ts';
import { formatOpenHours } from '../../lib/format.ts';
import { useGear } from '../../lib/profile.ts';
import { useStations } from '../../lib/events.ts';
import { useMyRequest, useRequestChange } from '../../lib/requests.ts';
import { RequestStatusTag } from '../requests/request-parts.tsx';
import { RequestForm } from '../requests/RequestForm.tsx';
import { useCurrentEvent } from './event-context.ts';
import { Section } from './event-parts.tsx';

/** An operator's own request to work this event (FR-10.1–10.7), the Request to Work page. */
export function EventRequestPage() {
  return <RequestToWork />;
}

/**
 * The request and its form. On the overview (`onOverview`, FR-10.9) it starts
 * as a Request to Work key that opens the form in place, and shows nothing
 * while loading or when the operator can't ask.
 */
export function RequestToWork({ onOverview = false }: { onOverview?: boolean }) {
  const event = useCurrentEvent();
  const mine = useMyRequest(event.id);
  const stations = useStations(event.id);
  const gear = useGear();
  const { save, withdraw } = useRequestChange(event.id);
  const [editing, setEditing] = useState(false);
  const [opened, setOpened] = useState(false);
  const [message, setMessage] = useState<{ tone: 'error' | 'success'; text: string } | null>(null);

  if (mine.isPending || stations.isPending || gear.isPending)
    return onOverview ? null : <LoadingState />;
  if (mine.isError || stations.isError || gear.isError)
    return onOverview ? null : (
      <ErrorState
        message="Couldn't load your request."
        onRetry={() => void Promise.all([mine.refetch(), stations.refetch(), gear.refetch()])}
      />
    );

  const { request, window: rules } = mine.data;
  const active = request && request.status !== 'withdrawn' ? request : null;
  const canEdit = active ? rules.canChange : rules.canCreate;
  const opens = stations.data.map((s) => s.opensAt).sort();
  const closes = stations.data.map((s) => s.closesAt).sort();
  const eventDay = {
    from: opens[0] ? utcToZoned(opens[0], event.timeZone) : `${event.startDate}T06:00`,
    until: closes.at(-1) ? utcToZoned(closes.at(-1)!, event.timeZone) : `${event.endDate}T18:00`,
  };
  const fail = (e: unknown) =>
    setMessage({
      tone: 'error',
      text: e instanceof ApiError ? e.message : 'Your request could not be saved.',
    });

  const form = (
    <RequestForm
      request={request}
      stations={stations.data}
      gear={gear.data}
      timeZone={event.timeZone}
      eventDay={eventDay}
      submitLabel={active ? 'Save changes' : 'Send request'}
      onSave={async (input) => {
        setMessage(null);
        await save.mutateAsync(input);
        setEditing(false);
        setOpened(false);
        setMessage({ tone: 'success', text: active ? 'Request updated.' : 'Request sent.' });
      }}
      onCancel={active ? () => setEditing(false) : onOverview ? () => setOpened(false) : undefined}
    />
  );

  // The overview stays quiet unless there is a request to show or one can be sent.
  if (onOverview && !active && !canEdit && !message) return null;

  return (
    <div className="flex max-w-3xl flex-col gap-6">
      {message && <FormMessage tone={message.tone}>{message.text}</FormMessage>}
      {rules.reason && !canEdit && !onOverview && (
        <FormMessage tone="error">{rules.reason}</FormMessage>
      )}

      {active && !editing ? (
        <Section
          title="Your request"
          action={
            rules.canChange && (
              <div className="flex flex-wrap gap-2">
                <Button variant="secondary" onClick={() => setEditing(true)}>
                  Change request
                </Button>
                <Button
                  variant="danger"
                  disabled={withdraw.isPending}
                  onClick={() => {
                    setMessage(null);
                    if (
                      rules.canCreate ||
                      window.confirm(
                        'Requests are closed for this event. If you withdraw, you can’t send a new request. Withdraw anyway?',
                      )
                    )
                      withdraw.mutate(undefined, {
                        onSuccess: () =>
                          setMessage({ tone: 'success', text: 'Request withdrawn.' }),
                        onError: fail,
                      });
                  }}
                >
                  Withdraw
                </Button>
              </div>
            )
          }
        >
          <dl className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <dt className="label-caps sm:w-40">Status</dt>
              <dd>
                <RequestStatusTag status={active.status} availability={active.availability} />
              </dd>
            </div>
            <div className="flex flex-wrap gap-3">
              <dt className="label-caps sm:w-40">Availability</dt>
              <dd>
                {AVAILABILITY_LABELS[active.availability]}
                {active.availableFrom &&
                  active.availableUntil &&
                  `, ${formatOpenHours(active.availableFrom, active.availableUntil, event.timeZone)}`}
              </dd>
            </div>
            {active.availability !== 'not_available' && (
              <>
                <div className="flex flex-wrap gap-3">
                  <dt className="label-caps sm:w-40">Stations</dt>
                  <dd>
                    {active.stations.length === 0 ? (
                      'Any station'
                    ) : (
                      <>
                        <ol className="list-decimal pl-5">
                          {active.stations.map((s) => {
                            const st = stations.data.find((x) => x.id === s.id);
                            return (
                              <li key={s.id}>
                                {String(s.number).padStart(2, '0')} {s.name}
                                {st && (
                                  <span className="ml-2 font-readout text-sm text-text-soft">
                                    {formatOpenHours(st.opensAt, st.closesAt, event.timeZone)}
                                  </span>
                                )}
                              </li>
                            );
                          })}
                        </ol>
                        {active.anyStation && <p>Then any other station</p>}
                      </>
                    )}
                  </dd>
                </div>
                <div className="flex flex-wrap gap-3">
                  <dt className="label-caps sm:w-40">Gear</dt>
                  <dd>
                    {active.gear.length === 0 ? (
                      'None offered'
                    ) : (
                      <ul className="flex flex-col gap-1">
                        {active.gear.map((g) => (
                          <li key={g.id} className="flex items-center gap-2">
                            {g.icon && <GearIcon name={g.icon} size={20} />}
                            {g.description}
                          </li>
                        ))}
                      </ul>
                    )}
                  </dd>
                </div>
              </>
            )}
            {active.notes && (
              <div className="flex flex-wrap gap-3">
                <dt className="label-caps sm:w-40">Notes</dt>
                <dd className="whitespace-pre-line">{active.notes}</dd>
              </div>
            )}
          </dl>
        </Section>
      ) : active && editing ? (
        <Section title="Change your request">{form}</Section>
      ) : canEdit && onOverview && !opened ? (
        <Section title="Request to work">
          <p className="text-text-soft">
            {request?.status === 'withdrawn'
              ? 'You withdrew your earlier request. You can send a new one.'
              : 'This event is open for requests. Say when you’re available, which stations you’d like and what gear you can bring.'}
          </p>
          <div>
            <Button
              onClick={() => {
                setMessage(null);
                setOpened(true);
              }}
            >
              Request to Work <span className="sr-only">{event.name}</span>
            </Button>
          </div>
        </Section>
      ) : canEdit ? (
        <Section title="Request to work this event">
          {request?.status === 'withdrawn' && (
            <p className="text-text-soft">
              You withdrew your earlier request. You can send a new one.
            </p>
          )}
          {form}
        </Section>
      ) : null}
    </div>
  );
}
