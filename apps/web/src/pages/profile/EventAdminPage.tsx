import type { EventAdminStatus } from '@hamcomms/shared';
import { useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import { Button, ErrorState, FormMessage, Led, LoadingState } from '../../components/ui/index.ts';
import { ApiError } from '../../lib/api.ts';
import {
  useAcceptEventAdmin,
  useEventAdminStatus,
  useGiveUpEventAdmin,
} from '../../lib/event-admin.ts';

const errorText = (error: unknown) =>
  error instanceof ApiError ? error.message : 'The change could not be saved.';

/** On the Profile page: your Event Administrator standing, with a link to the details. */
export function EventAdminSummary() {
  const status = useEventAdminStatus();
  const s = status.data;
  return (
    <section aria-labelledby="event-admin-heading" className="flex flex-col gap-3">
      <h2 id="event-admin-heading" className="label-caps">
        Event Administrator
      </h2>
      <p className="text-text-soft">
        {!s
          ? 'Event Administrators create and run events, and see the volunteers’ contact details.'
          : s.active
            ? `You are an Event Administrator and own ${s.ownedEventCount} ${s.ownedEventCount === 1 ? 'event' : 'events'}.`
            : s.held
              ? 'You are an Event Administrator, but your rights are paused until you finish the steps.'
              : 'Want to organize communications for an event? Event Administrators create and run events.'}
      </p>
      <div>
        <Link
          to="/profile/event-admin"
          className="focus-ring key-face inline-flex h-11 items-center px-4 font-display text-sm font-semibold tracking-[0.08em] uppercase"
        >
          {s?.held ? 'Event Administrator role' : 'Become an Event Administrator'}
        </Link>
      </div>
    </section>
  );
}

function Step({ done, children }: { done: boolean; children: ReactNode }) {
  return (
    <li className="flex items-start gap-3">
      <Led on={done} />
      <span>
        <span className="sr-only">{done ? 'Done: ' : 'To do: '}</span>
        {children}
      </span>
    </li>
  );
}

/** The agreement, and the box to accept it (FR-1.14, FR-1.15). */
function AgreementForm({ status, submitLabel }: { status: EventAdminStatus; submitLabel: string }) {
  const [accepted, setAccepted] = useState(false);
  const accept = useAcceptEventAdmin();
  const navigate = useNavigate();
  return (
    <form
      aria-label="Event Administrator agreement"
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        accept.mutate(status.agreement.version, { onSuccess: () => void navigate('/manage') });
      }}
    >
      <article
        aria-label={`Event Administrator agreement, version ${status.agreement.version}`}
        className="lcd rich-text max-h-[28rem] overflow-y-auto p-5"
        tabIndex={0}
        dangerouslySetInnerHTML={{ __html: status.agreement.body }}
      />
      {accept.isError && <FormMessage tone="error">{errorText(accept.error)}</FormMessage>}
      <label className="flex min-h-11 items-center gap-3">
        <input
          type="checkbox"
          className="size-5 accent-[var(--ro-accent-fill)]"
          checked={accepted}
          onChange={(e) => setAccepted(e.target.checked)}
        />
        I have read and accept the Event Administrator agreement (version {status.agreement.version}
        ).
      </label>
      <div>
        <Button type="submit" disabled={!accepted || !status.twoStepOn || accept.isPending}>
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}

/**
 * Becoming an Event Administrator (FR-1.14): two-step sign-in, then the
 * agreement. Also where the role is given up (FR-1.17) and a new agreement
 * version accepted (FR-1.15).
 */
export function EventAdminPage() {
  const status = useEventAdminStatus();
  const giveUp = useGiveUpEventAdmin();
  const [message, setMessage] = useState<string | null>(null);

  if (status.isPending) return <LoadingState />;
  if (status.isError)
    return (
      <ErrorState
        message="Couldn't load your Event Administrator details."
        onRetry={() => void status.refetch()}
      />
    );
  const s = status.data;
  const agreementCurrent = s.acceptedVersion === s.agreement.version;

  return (
    <div className="flex max-w-2xl flex-col gap-8">
      <section aria-labelledby="ea-heading" className="flex flex-col gap-3">
        <h2 id="ea-heading" className="font-display text-xl font-semibold">
          Event Administrator
        </h2>
        {s.active ? (
          <p>
            You are an Event Administrator. Create events and run the ones you own from{' '}
            <Link to="/manage" className="focus-ring text-accent-text underline">
              Events I manage
            </Link>
            .
          </p>
        ) : (
          <>
            <p>
              Event Administrators create events, appoint Event Coordinators, invite Event
              Organizers and staff their stations. They see the contact details of the volunteers
              who ask to work their events, so they must use two-step sign-in and accept an
              agreement about handling those details.
            </p>
            <p className="text-text-soft">
              Your name, callsign, email address and mobile phone number will be visible to the
              Event Organizers of the events you run, whatever your contact-sharing setting.
            </p>
          </>
        )}
      </section>

      {!s.active && (
        <section aria-labelledby="ea-steps-heading" className="flex flex-col gap-3">
          <h2 id="ea-steps-heading" className="label-caps">
            Steps
          </h2>
          <ol className="flex flex-col gap-2">
            <Step done={s.twoStepOn}>
              Set up two-step sign-in{' '}
              {!s.twoStepOn && (
                <>
                  on your{' '}
                  <Link to="/profile" className="focus-ring text-accent-text underline">
                    Profile details
                  </Link>
                </>
              )}
            </Step>
            <Step done={agreementCurrent}>
              {s.held && s.acceptedVersion !== null
                ? 'Accept the new version of the agreement'
                : 'Read and accept the agreement'}
            </Step>
          </ol>
        </section>
      )}

      {(!s.held || !agreementCurrent) && (
        <section aria-labelledby="ea-agreement-heading" className="flex flex-col gap-3">
          <h2 id="ea-agreement-heading" className="label-caps">
            The agreement
          </h2>
          {!s.twoStepOn && (
            <FormMessage tone="error">
              Set up two-step sign-in first; then you can accept the agreement.
            </FormMessage>
          )}
          <AgreementForm
            status={s}
            submitLabel={s.held ? 'Accept the new version' : 'Become an Event Administrator'}
          />
        </section>
      )}

      {s.held && (
        <section aria-labelledby="ea-give-up-heading" className="flex flex-col gap-3">
          <h2 id="ea-give-up-heading" className="label-caps">
            Give up the role
          </h2>
          <p className="text-text-soft">
            Before you stop, transfer your events to another Event Administrator from each event’s
            page, so their volunteers aren’t left without a contact. Events you still own become
            read-only until an Administrator transfers them.
          </p>
          {message && <FormMessage tone="error">{message}</FormMessage>}
          <div>
            <Button
              variant="danger"
              disabled={giveUp.isPending}
              onClick={() => {
                const owned =
                  s.ownedEventCount > 0
                    ? ` You still own ${s.ownedEventCount} ${s.ownedEventCount === 1 ? 'event, which becomes' : 'events, which become'} read-only.`
                    : '';
                if (!window.confirm(`Give up the Event Administrator role?${owned}`)) return;
                setMessage(null);
                giveUp.mutate(undefined, { onError: (e) => setMessage(errorText(e)) });
              }}
            >
              Give up the role
            </Button>
          </div>
        </section>
      )}
    </div>
  );
}
