import { z } from 'zod';
import { callsignSchema, emailSchema, fullNameSchema } from './auth.ts';
import { optionalText } from './profile.ts';

/** The public form for asking for an invitation (FR-18.1). */
export const invitationRequestSchema = z.object({
  fullName: fullNameSchema,
  callsign: callsignSchema,
  email: emailSchema,
  countryCode: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{2}$/, { error: 'Choose your country.' }),
  voucherCallsign: z
    .string()
    .trim()
    .toUpperCase()
    .max(12, { error: 'Use at most 12 characters.' })
    .transform((v) => (v === '' ? null : v))
    .nullable()
    .default(null),
  note: optionalText(500).default(null),
  /** A trap for bots (FR-18.11): people leave it empty; it is hidden from them. */
  website: z.string().max(500).optional(),
});
export type InvitationRequestInput = z.input<typeof invitationRequestSchema>;

export type InvitationRequestStatus =
  'unconfirmed' | 'checking' | 'vouching' | 'review' | 'approved' | 'declined';

export type ApprovalMethod = 'licence' | 'voucher' | 'invitation' | 'admin';

export const APPROVAL_METHOD_LABELS: Record<ApprovalMethod, string> = {
  licence: 'Licence check',
  voucher: 'Vouched for',
  invitation: 'Invited',
  admin: 'Approved by an Administrator',
};

/** A request as an Administrator reviews it (FR-18.7). */
export interface InvitationRequestView {
  id: string;
  fullName: string;
  callsign: string;
  email: string;
  countryCode: string;
  voucherCallsign: string | null;
  note: string | null;
  status: InvitationRequestStatus;
  licence: {
    source: 'callook' | 'fcc' | null;
    result:
      'match' | 'name_mismatch' | 'not_found' | 'inactive' | 'unavailable' | 'not_checked' | null;
    name: string | null;
  };
  voucher: { name: string; callsign: string | null } | null;
  voucherAnswer: 'vouched' | 'declined' | 'too_new' | 'no_answer' | 'not_found' | null;
  /** The callsign already belongs to a member. */
  callsignTaken: boolean;
  approvalMethod: ApprovalMethod | null;
  decidedBy: string | null;
  decidedAt: string | null;
  declineReason: string | null;
  createdAt: string;
}

/** A request someone named you to vouch for (FR-18.6). */
export interface VouchRequest {
  id: string;
  fullName: string;
  callsign: string;
  countryCode: string;
  note: string | null;
  createdAt: string;
}

export const LICENCE_RESULT_LABELS: Record<
  NonNullable<InvitationRequestView['licence']['result']>,
  string
> = {
  match: 'Active licence, name matches',
  name_mismatch: 'Licence found, but the name doesn’t match',
  not_found: 'No licence found',
  inactive: 'Licence not active',
  unavailable: 'Couldn’t be checked',
  not_checked: 'Not checked (not U.S., or checks are off)',
};

/** An Administrator's decision on a request (FR-18.7, FR-18.8). */
export const invitationRequestDecisionSchema = z.discriminatedUnion('decision', [
  z.object({ decision: z.literal('approve') }),
  z.object({
    decision: z.literal('decline'),
    reason: z.string().trim().max(2000).optional(),
  }),
]);
