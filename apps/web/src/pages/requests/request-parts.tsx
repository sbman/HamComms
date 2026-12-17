import { REQUEST_STATUS_LABELS, type Availability, type RequestStatus } from '@hamcomms/shared';

const STATUS_STYLES: Record<RequestStatus, string> = {
  pending: 'border border-accent-text text-accent-text',
  assigned: 'bg-accent text-on-accent',
  not_assigned: 'border border-label text-label',
  withdrawn: 'border border-dashed border-label text-label',
};

/** A request's status as a tag (FR-10.8); "Not available" replies show that instead of Pending. */
export function RequestStatusTag({
  status,
  availability,
}: {
  status: RequestStatus;
  availability?: Availability;
}) {
  const declined = availability === 'not_available' && status === 'pending';
  const text = declined ? 'Not available' : REQUEST_STATUS_LABELS[status];
  return (
    <span
      className={`inline-flex items-center rounded-[2px] px-2 py-0.5 font-readout text-sm whitespace-nowrap uppercase ${declined ? STATUS_STYLES.not_assigned : STATUS_STYLES[status]}`}
    >
      {text}
    </span>
  );
}
