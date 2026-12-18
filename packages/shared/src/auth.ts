import { homeLocationSchema } from './search.ts';
import type { PreviewInfo } from './preview.ts';
import { z } from 'zod';

/** Roles an invitation can grant (FR-3.1). Event Coordinator is assigned per event, not invited. */
export const INVITATION_ROLES = ['operator', 'organizer', 'administrator'] as const;
export type InvitationRole = (typeof INVITATION_ROLES)[number];

export const ROLE_LABELS: Record<InvitationRole | 'coordinator' | 'eventAdmin', string> = {
  operator: 'Operator',
  organizer: 'Event Organizer',
  administrator: 'Administrator',
  coordinator: 'Event Coordinator',
  eventAdmin: 'Event Administrator',
};

export const PASSWORD_MIN_LENGTH = 12;
export const PASSWORD_MAX_LENGTH = 128;

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email({ error: 'Enter a valid email address.' }));

/** Length rules only; the server also checks breached and easily guessed passwords (TR-5.5). */
export const passwordSchema = z
  .string()
  .min(PASSWORD_MIN_LENGTH, { error: `Use at least ${PASSWORD_MIN_LENGTH} characters.` })
  .max(PASSWORD_MAX_LENGTH, { error: `Use at most ${PASSWORD_MAX_LENGTH} characters.` });

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, { error: 'Enter your password.' }).max(PASSWORD_MAX_LENGTH),
});

/** FR-2.9: a 6-digit code from an authenticator app, or a recovery code. */
export const mfaCodeSchema = z
  .string()
  .trim()
  .min(6, { error: 'Enter the 6-digit code from your app, or a recovery code.' })
  .max(20, { error: 'Enter the 6-digit code from your app, or a recovery code.' });

/** Second step of signing in (FR-2.9). */
export const mfaLoginSchema = z.object({ challenge: z.string().min(1), code: mfaCodeSchema });

/** Confirms a new authenticator app with its current code. */
export const mfaEnableSchema = z.object({
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, { error: 'Enter the 6-digit code your app shows.' }),
});

/** Turning two-step sign-in off, or replacing recovery codes, needs your password. */
export const mfaPasswordSchema = z.object({
  password: z.string().min(1, { error: 'Enter your password.' }).max(PASSWORD_MAX_LENGTH),
});

/** A security key's name, e.g. "Blue YubiKey" (FR-2.9). */
export const securityKeyNameSchema = z
  .string()
  .trim()
  .min(1, { error: 'Give the key a name, such as “Blue YubiKey”.' })
  .max(50, { error: 'Use at most 50 characters.' });

export const securityKeyNameFormSchema = z.object({ name: securityKeyNameSchema });

export interface SecurityKeySummary {
  id: string;
  name: string;
  createdAt: string;
  lastUsedAt: string | null;
}

export interface MfaStatus {
  /** Two-step sign-in is on: an authenticator app, a security key, or both. */
  enabled: boolean;
  /** An authenticator app is set up. */
  totp: boolean;
  securityKeys: SecurityKeySummary[];
  /** Unused recovery codes. */
  recoveryCodesLeft: number;
  /** Required for this account: an Administrator or Event Administrator (FR-2.9). */
  required: boolean;
}

/** The second-step methods a sign-in can use (FR-2.9). Recovery codes always work. */
export interface MfaMethods {
  totp: boolean;
  securityKey: boolean;
}

export interface MfaSetup {
  /** For typing into the app by hand. */
  secret: string;
  otpauthUrl: string;
  /** The QR code, as an SVG path on a square of this many units. */
  qr: { size: number; path: string };
}

export const passwordChangeSchema = z.object({
  currentPassword: z.string().min(1, { error: 'Enter your current password.' }),
  newPassword: passwordSchema,
});

export const passwordResetRequestSchema = z.object({ email: emailSchema });

/** Changing your own sign-in email (FR-7.5): the new address and your password. */
export const emailChangeSchema = z.object({
  newEmail: emailSchema,
  password: z.string().min(1, { error: 'Enter your password.' }).max(PASSWORD_MAX_LENGTH),
});

export const emailChangeConfirmSchema = z.object({ token: z.string().min(1) });

/** A sign-in email change waiting for the link in the new address's inbox. */
export interface EmailChangeStatus {
  pending: { newEmail: string; expiresAt: string } | null;
}

export const passwordResetConfirmSchema = z.object({
  token: z.string().min(1),
  password: passwordSchema,
});

export const fullNameSchema = z
  .string()
  .trim()
  .min(1, { error: 'Enter your name.' })
  .max(100, { error: 'Use at most 100 characters.' });

/** Upper-cased, but deliberately not format-checked (owner decision: no callsign validation). */
export const callsignSchema = z
  .string()
  .trim()
  .toUpperCase()
  .min(1, { error: 'Enter your callsign.' })
  .max(12, { error: 'Use at most 12 characters.' });

export const phoneSchema = z
  .string()
  .trim()
  .min(7, { error: 'Enter a phone number.' })
  .max(30, { error: 'Use at most 30 characters.' })
  .regex(/^[0-9+()\-.\s]+$/, { error: 'Use digits, spaces and + ( ) - . only.' });

/**
 * Accepting an invitation (FR-3.7). Operators and Administrators also give
 * their callsign, mobile phone and contact-sharing choice; the server checks
 * those against the invitation's role.
 */
export const acceptInvitationSchema = z.object({
  token: z.string().min(1),
  password: passwordSchema,
  fullName: fullNameSchema,
  callsign: callsignSchema.optional(),
  mobilePhone: phoneSchema.optional(),
  contactSharing: z.boolean().optional(),
  /** FR-7.8 (b): share phone and email with the members of my groups. */
  groupContactSharing: z.boolean().optional(),
  /** Required for operators; one of the organization's sizes. */
  tshirtSize: z.string().trim().max(20).optional(),
  /** FR-3.7, FR-21.2: the version of the terms of use accepted. */
  termsVersion: z.number().int().min(1, { error: 'Accept the terms of use.' }),
  /** FR-3.7, FR-7.11: operators' home location, from a lookup; can be added later. */
  homeLocation: homeLocationSchema.optional(),
});

/**
 * The first screen of accepting an invitation: the password alone, checked
 * before the profile screen (so password managers see a plain sign-up form).
 */
/**
 * The first screen of accepting an invitation. The email is typed again, and
 * must be the invited address, so password managers save it as the username
 * (they take the username from fields typed beside a new password).
 */
export const invitationPasswordSchema = z.object({
  token: z.string().min(1),
  email: emailSchema,
  password: passwordSchema,
  /** FR-3.7, FR-21.2: the version of the terms of use shown, accepted on this screen. */
  termsVersion: z.number().int().min(1).optional(),
});

export const INVITATION_EMAIL_MISMATCH = 'This isn’t the address your invitation was sent to.';

export const createInvitationsSchema = z.object({
  /** One or more addresses with the same role (FR-3.9). */
  emails: z
    .array(emailSchema)
    .min(1, { error: 'Enter at least one email address.' })
    .max(50, { error: 'Invite at most 50 people at once.' }),
  role: z.enum(INVITATION_ROLES),
  /** Required for Event Organizers: the events they can see (FR-3.2). */
  eventIds: z.array(z.uuid()).default([]),
});

/** The signed-in user, as returned by GET /api/v1/auth/session. */
export interface SessionUser {
  id: string;
  email: string;
  fullName: string;
  callsign: string | null;
  kind: 'operator' | 'organizer';
  /** Administrator rights in effect (TR-5.20). */
  isAdmin: boolean;
  /** Event Administrator rights in effect (FR-1.14, TR-5.20). */
  isEventAdmin: boolean;
  /** Events this user owns as an Event Administrator (FR-1.18); empty while the rights lapse. */
  ownedEventIds: string[];
  /** Events this user coordinates (FR-1.5). */
  coordinatorEventIds: string[];
  /** Events this Event Organizer is linked to (FR-1.8). */
  organizerEventIds: string[];
  contactSharing: boolean;
  /** Saved theme choice (Style Guide §2.5). */
  themePreference: 'system' | 'dark' | 'light';
  /** Set while an Administrator previews a role (FR-1.13). */
  preview?: PreviewInfo;
  /**
   * FR-1.16, FR-2.9: an Administrator or Event Administrator who must set up
   * two-step sign-in before their rights apply (they act as an Operator until then).
   */
  mfaSetupNeeded?: boolean;
  /** FR-1.15: an Event Administrator who must accept the current agreement first. */
  agreementNeeded?: boolean;
  /** FR-21.2: the terms of use changed; accept the current version to carry on. */
  termsNeeded?: boolean;
}

/** "an Operator", "an Event Organizer": the role label with the right article. */
export function withArticle(label: string): string {
  return `${/^[aeiou]/i.test(label) ? 'an' : 'a'} ${label}`;
}

/** Human-readable role for display, most senior first. */
export function primaryRoleLabel(
  user: Pick<SessionUser, 'kind' | 'isAdmin' | 'isEventAdmin' | 'coordinatorEventIds'>,
) {
  if (user.isAdmin) return ROLE_LABELS.administrator;
  if (user.isEventAdmin) return ROLE_LABELS.eventAdmin;
  if (user.kind === 'organizer') return ROLE_LABELS.organizer;
  if (user.coordinatorEventIds.length > 0) return ROLE_LABELS.coordinator;
  return ROLE_LABELS.operator;
}

export type InvitationStatus = 'pending' | 'accepted' | 'expired' | 'revoked';

export interface InvitationSummary {
  id: string;
  email: string;
  role: InvitationRole;
  status: InvitationStatus;
  events: { id: string; name: string }[];
  invitedBy: string | null;
  createdAt: string;
  expiresAt: string;
}

export interface UserSummary {
  id: string;
  email: string;
  fullName: string;
  callsign: string | null;
  kind: 'operator' | 'organizer';
  isAdmin: boolean;
  /** Holds the Event Administrator role (FR-1.14). */
  isEventAdmin: boolean;
  active: boolean;
  lastLoginAt: string | null;
  /** Uses two-step sign-in (FR-2.9). */
  mfaEnabled: boolean;
  /** An Administrator removed their Event Administrator role; they can't upgrade again until it's lifted (FR-1.17). */
  eventAdminRevoked: boolean;
}
