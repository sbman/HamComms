import {
  APPROVAL_METHOD_LABELS,
  LICENCE_RESULT_LABELS,
  type InvitationRequestView,
} from '@hamcomms/shared';
import { useState } from 'react';
import {
  Button,
  EmptyState,
  ErrorState,
  FormMessage,
  LoadingState,
  Panel,
  TextAreaField,
} from '../../components/ui/index.ts';
import { ApiError } from '../../lib/api.ts';
import {
  useDecideInvitationRequest,
  useInvitationRequests,
} from '../../lib/invitation-requests.ts';
import { PageHeader } from '../PageHeader.tsx';

const VOUCHER_ANSWERS: Record<NonNullable<InvitationRequestView['voucherAnswer']>, string> = {
  vouched: 'Vouched',
  declined: 'Declined: doesn’t know them',
  too_new: 'Account too new to vouch',
  no_answer: 'Didn’t answer in time',
  not_found: 'No member has this callsign',
};

const STATUS_LABELS: Record<InvitationRequestView['status'], string> = {
  unconfirmed: 'Unconfirmed',
  checking: 'Checking',
  vouching: 'Waiting for voucher',
  review: 'Waiting for review',
  approved: 'Approved',
  declined: 'Declined',
};

function country(code: string) {
  try {
    return new Intl.DisplayNames(undefined, { type: 'region' }).of(code) ?? code;
  } catch {
    return code;
  }
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-1 sm:grid-cols-[12rem_1fr]">
      <dt className="label-caps text-text-soft">{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

function RequestCard({ request: r }: { request: InvitationRequestView }) {
  const decide = useDecideInvitationRequest();
  const [declining, setDeclining] = useState(false);
  const [reason, setReason] = useState('');
  const open = ['checking', 'vouching', 'review'].includes(r.status);
  const headingId = `request-${r.id}`;
  return (
    <li aria-labelledby={headingId}>
      <Panel variant="item" as="div">
        <h2 id={headingId} className="text-lg font-semibold">
          {r.fullName} <span className="font-readout text-accent-text">{r.callsign}</span>
        </h2>
        <dl className="flex flex-col gap-2 text-sm">
          <Row label="Status">{STATUS_LABELS[r.status]}</Row>
          <Row label="Email">{r.email}</Row>
          <Row label="Country">{country(r.countryCode)}</Row>
          <Row label="Licence check">
            {r.licence.result ? LICENCE_RESULT_LABELS[r.licence.result] : '—'}
            {r.licence.name && <> (licence name: {r.licence.name})</>}
            {r.licence.source && <> · from callook.info</>}
          </Row>
          {r.voucherCallsign && (
            <Row label="Named voucher">
              {r.voucher ? `${r.voucher.name} (${r.voucherCallsign})` : r.voucherCallsign}
              {r.voucherAnswer && <> · {VOUCHER_ANSWERS[r.voucherAnswer]}</>}
            </Row>
          )}
          {r.note && (
            <Row label="Note">
              <span className="whitespace-pre-line">{r.note}</span>
            </Row>
          )}
          <Row label="Received">{new Date(r.createdAt).toLocaleString()}</Row>
          {r.approvalMethod && (
            <Row label="Approved by">
              {APPROVAL_METHOD_LABELS[r.approvalMethod]}
              {r.decidedBy && <> ({r.decidedBy})</>}
            </Row>
          )}
          {r.status === 'declined' && (
            <Row label="Declined">
              {r.decidedBy ?? '—'}
              {r.declineReason && <>: {r.declineReason}</>}
            </Row>
          )}
        </dl>
        {r.callsignTaken && open && (
          <FormMessage tone="error">
            A member already has the callsign {r.callsign}. Sort this out before approving.
          </FormMessage>
        )}
        {decide.isError && (
          <FormMessage tone="error">
            {decide.error instanceof ApiError ? decide.error.message : 'That didn’t work.'}
          </FormMessage>
        )}
        {open &&
          (declining ? (
            <form
              className="flex flex-col gap-3"
              onSubmit={(e) => {
                e.preventDefault();
                decide.mutate({ id: r.id, decision: 'decline', reason });
              }}
            >
              <TextAreaField
                label="Reason (optional, sent to them)"
                rows={3}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
              <div className="flex flex-wrap gap-3">
                <Button type="submit" variant="danger" disabled={decide.isPending}>
                  Decline <span className="sr-only">{r.fullName}</span>
                </Button>
                <Button variant="secondary" onClick={() => setDeclining(false)}>
                  Cancel
                </Button>
              </div>
            </form>
          ) : (
            <div className="flex flex-wrap gap-3">
              <Button
                disabled={decide.isPending || r.callsignTaken}
                onClick={() => decide.mutate({ id: r.id, decision: 'approve' })}
              >
                Approve and invite <span className="sr-only">{r.fullName}</span>
              </Button>
              <Button variant="secondary" onClick={() => setDeclining(true)}>
                Decline… <span className="sr-only">{r.fullName}</span>
              </Button>
            </div>
          ))}
      </Panel>
    </li>
  );
}

/** FR-18.7: requests the licence check and vouching couldn't approve. */
export function InvitationRequestsPage() {
  const [all, setAll] = useState(false);
  const requests = useInvitationRequests(all);
  return (
    <>
      <PageHeader title="Requests to join">
        Requests that the licence check and vouching couldn’t approve. Approving sends an
        invitation; declining emails the reason, if you give one, and they can ask again after the
        waiting period in Settings.
      </PageHeader>
      <label className="mb-4 flex min-h-11 items-center gap-3">
        <input
          type="checkbox"
          className="focus-ring size-5 accent-[var(--ro-accent-fill)]"
          checked={all}
          onChange={(e) => setAll(e.target.checked)}
        />
        Include requests still being checked, and decided ones
      </label>
      {requests.isPending ? (
        <LoadingState />
      ) : requests.isError ? (
        <ErrorState message="Couldn’t load the requests." onRetry={() => void requests.refetch()} />
      ) : requests.data.length === 0 ? (
        <EmptyState title="No requests waiting" />
      ) : (
        <Panel as="div" className="max-w-3xl">
          <ul className="flex flex-col gap-4">
            {requests.data.map((r) => (
              <RequestCard key={r.id} request={r} />
            ))}
          </ul>
        </Panel>
      )}
    </>
  );
}
