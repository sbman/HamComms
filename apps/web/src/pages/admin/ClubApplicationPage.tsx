import { useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router';
import {
  Button,
  DisplayField,
  ErrorState,
  FormMessage,
  LoadingState,
  TextAreaField,
} from '../../components/ui/index.ts';
import { api, ApiError } from '../../lib/api.ts';
import { useClubApplication, useClubApplicationChange } from '../../lib/groups.ts';
import { PageHeader } from '../PageHeader.tsx';
import { Section } from '../events/event-parts.tsx';

const errorText = (e: unknown) => (e instanceof ApiError ? e.message : 'That didn’t work.');

function Row({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5 sm:flex-row sm:gap-4">
      <dt className="label-caps sm:w-48 sm:shrink-0">{term}</dt>
      <dd>{children ?? '—'}</dd>
    </div>
  );
}

/**
 * One club application (FR-17.17–FR-17.19): the details, a confirmation
 * request to the representative, and the decision with a record of how the
 * club was verified.
 */
export function ClubApplicationPage() {
  const { id = '' } = useParams();
  const application = useClubApplication(id);
  const [confirmTo, setConfirmTo] = useState('');
  const [method, setMethod] = useState('');
  const [notes, setNotes] = useState('');
  const [reason, setReason] = useState('');
  const [message, setMessage] = useState<{ tone: 'error' | 'success'; text: string } | null>(null);
  const confirm = useClubApplicationChange(id, (email: string) =>
    api(`/api/v1/admin/club-applications/${id}/confirmation`, { method: 'POST', body: { email } }),
  );
  const decide = useClubApplicationChange(id, (body: object) =>
    api(`/api/v1/admin/club-applications/${id}/decision`, { method: 'POST', body }),
  );
  const done = (text: string) => setMessage({ tone: 'success', text });
  const fail = (e: unknown) => setMessage({ tone: 'error', text: errorText(e) });

  if (application.isPending) return <LoadingState />;
  if (application.isError)
    return (
      <ErrorState
        message="Couldn't load the application."
        onRetry={() => void application.refetch()}
      />
    );
  const a = application.data;
  const pending = a.status === 'pending';

  return (
    <>
      <p className="mb-2">
        <Link to="/admin/clubs" className="focus-ring text-sm text-accent-text underline">
          ← Club applications
        </Link>
      </p>
      <PageHeader title={a.clubName}>
        {a.kind === 'new' ? 'Application to be a verified club' : 'Change to a verified club'} ·{' '}
        {a.status}
      </PageHeader>
      {message && (
        <div className="mb-4 max-w-3xl">
          <FormMessage tone={message.tone}>{message.text}</FormMessage>
        </div>
      )}
      <div className="grid max-w-5xl gap-10 xl:grid-cols-2">
        <Section title="The application">
          <dl className="lcd flex flex-col gap-3 p-4">
            <Row term="Group">
              <Link to={`/groups/${a.group.id}`} className="focus-ring text-accent-text underline">
                {a.group.name}
              </Link>
            </Row>
            <Row term="Applicant">{a.applicant}</Row>
            <Row term="Club callsign">{a.clubCallsign}</Row>
            <Row term="Website">{a.website}</Row>
            <Row term="Region">
              {[a.county, a.regionName, a.countryCode].filter(Boolean).join(', ') || null}
            </Row>
            <Row term="Representative">
              {a.representativeName}, {a.representativeRole}
            </Row>
            <Row term="Representative’s contact (as given)">
              {[a.representativeEmail, a.representativePhone].filter(Boolean).join(' · ') || null}
            </Row>
            <Row term="Note">{a.note}</Row>
            {a.confirmation && (
              <Row term="Confirmation request">
                Sent to {a.confirmation.email} on{' '}
                {new Date(a.confirmation.sentAt).toLocaleDateString()}:{' '}
                {a.confirmation.answer === 'confirmed'
                  ? 'the club confirmed'
                  : a.confirmation.answer === 'denied'
                    ? 'the club denied it'
                    : 'no answer yet'}
              </Row>
            )}
            {!pending && (
              <>
                <Row term="Decided by">
                  {a.decidedBy}
                  {a.decidedAt ? `, ${new Date(a.decidedAt).toLocaleDateString()}` : ''}
                </Row>
                {a.verificationMethod && (
                  <Row term="How it was verified">{a.verificationMethod}</Row>
                )}
                {a.verificationNotes && <Row term="Notes">{a.verificationNotes}</Row>}
                {a.declineReason && <Row term="Reason declined">{a.declineReason}</Row>}
              </>
            )}
          </dl>
        </Section>
        {pending && (
          <div className="flex flex-col gap-10">
            <Section title="Ask the club">
              <p className="text-sm text-text-soft">
                Use an address from an independent source, such as the club’s website or a national
                association’s club listing, not only the one in the application. The club gets a
                link to confirm or deny.
              </p>
              <form
                aria-label="Ask the club"
                className="flex flex-col gap-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  setMessage(null);
                  confirm.mutate(confirmTo, {
                    onSuccess: () => done('Confirmation request sent.'),
                    onError: fail,
                  });
                }}
              >
                <DisplayField
                  label="Club’s email address"
                  type="email"
                  value={confirmTo}
                  onChange={(e) => setConfirmTo(e.target.value)}
                />
                <div>
                  <Button
                    type="submit"
                    variant="secondary"
                    disabled={confirm.isPending || !confirmTo.trim()}
                  >
                    Send confirmation request
                  </Button>
                </div>
              </form>
            </Section>
            <Section title="Approve">
              <form
                aria-label="Approve"
                className="flex flex-col gap-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  setMessage(null);
                  decide.mutate(
                    { decision: 'approve', verificationMethod: method, verificationNotes: notes },
                    {
                      onSuccess: () => done('Approved; the applicant has been emailed.'),
                      onError: fail,
                    },
                  );
                }}
              >
                <DisplayField
                  label="How you confirmed it with the club"
                  hint="E.g. a phone call with the club president."
                  value={method}
                  onChange={(e) => setMethod(e.target.value)}
                />
                <TextAreaField
                  label="Where the contact details came from, and notes"
                  rows={3}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                />
                <div>
                  <Button
                    type="submit"
                    disabled={decide.isPending || !method.trim() || !notes.trim()}
                  >
                    Approve
                  </Button>
                </div>
              </form>
            </Section>
            <Section title="Decline">
              <form
                aria-label="Decline"
                className="flex flex-col gap-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  setMessage(null);
                  decide.mutate(
                    { decision: 'decline', reason },
                    {
                      onSuccess: () => done('Declined; the applicant has been emailed.'),
                      onError: fail,
                    },
                  );
                }}
              >
                <TextAreaField
                  label="Reason"
                  hint="Emailed to the applicant."
                  rows={3}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                />
                <div>
                  <Button
                    type="submit"
                    variant="danger"
                    disabled={decide.isPending || !reason.trim()}
                  >
                    Decline
                  </Button>
                </div>
              </form>
            </Section>
          </div>
        )}
      </div>
    </>
  );
}
