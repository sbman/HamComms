import { z } from 'zod';

/** Roles an invitation can grant (FR-3.1). Race Coordinator is assigned per race, not invited. */
export const INVITATION_ROLES = ['operator', 'organizer', 'administrator'] as const;
export type InvitationRole = (typeof INVITATION_ROLES)[number];

export const ROLE_LABELS: Record<InvitationRole | 'coordinator', string> = {
  operator: 'Operator',
  organizer: 'Race Organizer',
  administrator: 'Administrator',
  coordinator: 'Race Coordinator',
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

export const passwordChangeSchema = z.object({
  currentPassword: z.string().min(1, { error: 'Enter your current password.' }),
  newPassword: passwordSchema,
});

export const passwordResetRequestSchema = z.object({ email: emailSchema });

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
});

export const createInvitationsSchema = z.object({
  /** One or more addresses with the same role (FR-3.9). */
  emails: z
    .array(emailSchema)
    .min(1, { error: 'Enter at least one email address.' })
    .max(50, { error: 'Invite at most 50 people at once.' }),
  role: z.enum(INVITATION_ROLES),
  /** Required for Race Organizers: the races they can see (FR-3.2). */
  raceIds: z.array(z.uuid()).default([]),
});

/** The signed-in user, as returned by GET /api/v1/auth/session. */
export interface SessionUser {
  id: string;
  email: string;
  fullName: string;
  callsign: string | null;
  kind: 'operator' | 'organizer';
  isAdmin: boolean;
  /** Races this user coordinates (FR-1.5). */
  coordinatorRaceIds: string[];
  /** Races this Race Organizer is linked to (FR-1.8). */
  organizerRaceIds: string[];
  contactSharing: boolean;
  /** Saved theme choice (Style Guide §2.5). */
  themePreference: 'system' | 'dark' | 'light';
}

/** "an Operator", "a Race Organizer": the role label with the right article. */
export function withArticle(label: string): string {
  return `${/^[aeiou]/i.test(label) ? 'an' : 'a'} ${label}`;
}

/** Human-readable role for display, most senior first. */
export function primaryRoleLabel(
  user: Pick<SessionUser, 'kind' | 'isAdmin' | 'coordinatorRaceIds'>,
) {
  if (user.isAdmin) return ROLE_LABELS.administrator;
  if (user.kind === 'organizer') return ROLE_LABELS.organizer;
  if (user.coordinatorRaceIds.length > 0) return ROLE_LABELS.coordinator;
  return ROLE_LABELS.operator;
}

export type InvitationStatus = 'pending' | 'accepted' | 'expired' | 'revoked';

export interface InvitationSummary {
  id: string;
  email: string;
  role: InvitationRole;
  status: InvitationStatus;
  races: { id: string; name: string }[];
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
  active: boolean;
  lastLoginAt: string | null;
}

export interface RaceSummary {
  id: string;
  name: string;
  startDate: string;
  timeZone: string;
}
