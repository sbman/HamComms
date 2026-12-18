import { z } from 'zod';
import { emailSchema } from './auth.ts';
import { optionalPhone, optionalText } from './profile.ts';

export const GROUP_KINDS = ['team', 'club'] as const;
export type GroupKind = (typeof GROUP_KINDS)[number];
export const GROUP_JOIN_POLICIES = ['open', 'approval', 'invite'] as const;
export type GroupJoinPolicy = (typeof GROUP_JOIN_POLICIES)[number];
export type GroupRole = 'member' | 'manager';
export type GroupMemberStatus = 'active' | 'pending' | 'invited';

export const GROUP_JOIN_POLICY_LABELS: Record<GroupJoinPolicy, string> = {
  open: 'Anyone can join',
  approval: 'A Group Manager approves each request',
  invite: 'Invite only: hidden from the directory; only people a Group Manager invites can join',
};

/** A group named on an event or elsewhere. */
export interface GroupRef {
  id: string;
  name: string;
  /** A club an Administrator has verified (FR-17.15). */
  verifiedClub: boolean;
}

const optionalUrl = z
  .string()
  .trim()
  .max(300, { error: 'Use at most 300 characters.' })
  .transform((v) => (v === '' ? null : v))
  .pipe(
    z.url({ protocol: /^https?$/, error: 'Enter a web address starting with https://' }).nullable(),
  )
  .nullable()
  .default(null);

const optionalEmail = z
  .string()
  .trim()
  .transform((v) => (v === '' ? null : v))
  .pipe(emailSchema.nullable())
  .nullable()
  .default(null);

const countryCode = z
  .union([
    z.literal('').transform(() => null),
    z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z]{2}$/, { error: 'Use the two-letter country code, e.g. US.' }),
  ])
  .nullable()
  .default(null);

/** A group's details (FR-17.1), as its Group Managers edit them. */
export const groupSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, { error: 'Enter the group’s name.' })
    .max(100, { error: 'Use at most 100 characters.' }),
  description: z.string().trim().max(2000, { error: 'Use at most 2,000 characters.' }),
  countryCode,
  regionName: optionalText(100).default(null),
  county: optionalText(100).default(null),
  website: optionalUrl,
  contactEmail: optionalEmail,
  joinPolicy: z.enum(GROUP_JOIN_POLICIES),
});
export type GroupInput = z.output<typeof groupSchema>;

/** Applying to make a group a verified club (FR-17.16). */
export const clubApplicationSchema = z.object({
  clubName: groupSchema.shape.name,
  clubCallsign: z
    .string()
    .trim()
    .toUpperCase()
    .max(12, { error: 'Use at most 12 characters.' })
    .transform((v) => (v === '' ? null : v))
    .nullable()
    .default(null),
  website: optionalUrl,
  countryCode,
  regionName: optionalText(100).default(null),
  county: optionalText(100).default(null),
  representativeName: z
    .string()
    .trim()
    .min(1, { error: 'Enter the representative’s name.' })
    .max(100),
  representativeRole: z
    .string()
    .trim()
    .min(1, { error: 'Enter their role, e.g. president or secretary.' })
    .max(100),
  representativeEmail: optionalEmail,
  representativePhone: optionalPhone.default(null),
  note: optionalText(2000).default(null),
});
export type ClubApplicationInput = z.output<typeof clubApplicationSchema>;

/** An Administrator's record of how they verified a club (FR-17.17). */
export const clubDecisionSchema = z.discriminatedUnion('decision', [
  z.object({
    decision: z.literal('approve'),
    verificationMethod: z
      .string()
      .trim()
      .min(1, { error: 'Say how you confirmed it with the club, e.g. a phone call.' })
      .max(500),
    verificationNotes: z
      .string()
      .trim()
      .min(1, {
        error: 'Note where the contact details came from, e.g. the club’s website.',
      })
      .max(2000),
  }),
  z.object({
    decision: z.literal('decline'),
    reason: z.string().trim().min(1, { error: 'Give a reason; it is emailed.' }).max(2000),
  }),
]);

/** A message to all of a group's members (FR-17.12). */
export const groupMessageSchema = z.object({
  subject: z.string().trim().min(1, { error: 'Enter a subject.' }).max(150),
  message: z.string().trim().min(1, { error: 'Enter a message.' }).max(5000),
});

export interface GroupSummary extends GroupRef {
  kind: GroupKind;
  description: string;
  countryCode: string | null;
  regionName: string | null;
  county: string | null;
  joinPolicy: GroupJoinPolicy;
  memberCount: number;
  hasLogo: boolean;
  suspended: boolean;
  /** The viewer's membership, if any. */
  myMembership: { role: GroupRole; status: GroupMemberStatus; notifyEvents: boolean } | null;
}

export interface GroupMemberView {
  id: string;
  fullName: string;
  callsign: string | null;
  role: GroupRole;
  status: GroupMemberStatus;
  /** Present only when the viewer may see them (FR-17.9, FR-7.8, TR-5.11). */
  email?: string;
  mobilePhone?: string | null;
}

export interface GroupDetail extends GroupSummary {
  website: string | null;
  contactEmail: string | null;
  clubCallsign: string | null;
  suspensionReason: string | null;
  /** A pending club application, for its Group Managers and Administrators. */
  pendingApplication: { id: string; kind: 'new' | 'change'; createdAt: string } | null;
  permissions: {
    /** Edit, manage members and managers, email members (FR-17.3, FR-17.12). */
    manage: boolean;
    /** Administrators: suspend and delete (FR-17.13). */
    administer: boolean;
    /** See the member list (FR-17.9). */
    viewMembers: boolean;
  };
}

export interface ClubApplicationView {
  id: string;
  kind: 'new' | 'change';
  status: 'pending' | 'approved' | 'declined' | 'withdrawn';
  group: { id: string; name: string; kind: GroupKind };
  applicant: string | null;
  clubName: string;
  clubCallsign: string | null;
  website: string | null;
  countryCode: string | null;
  regionName: string | null;
  county: string | null;
  representativeName: string;
  representativeRole: string;
  representativeEmail: string | null;
  representativePhone: string | null;
  note: string | null;
  verificationMethod: string | null;
  verificationNotes: string | null;
  confirmation: {
    email: string;
    sentAt: string;
    answer: 'confirmed' | 'denied' | null;
    answeredAt: string | null;
  } | null;
  decidedBy: string | null;
  decidedAt: string | null;
  declineReason: string | null;
  createdAt: string;
}
