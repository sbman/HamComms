import { z } from 'zod';

/** A published version of the Event Administrator agreement (FR-1.15). */
export interface AgreementText {
  version: number;
  /** Sanitized rich-text HTML. */
  body: string;
  publishedAt: string;
}

/** Your standing as an Event Administrator, for the profile's upgrade page (FR-1.14–FR-1.17). */
export interface EventAdminStatus {
  /** You hold the role. */
  held: boolean;
  /** Its rights apply now: two-step sign-in is on and the current agreement accepted (TR-5.20). */
  active: boolean;
  twoStepOn: boolean;
  /** The current agreement. */
  agreement: AgreementText;
  /** The newest version you accepted, if any. */
  acceptedVersion: number | null;
  /** Events you own (FR-1.18). */
  ownedEventCount: number;
}

/** Upgrading to Event Administrator, or accepting a new agreement version (FR-1.14, FR-1.15). */
export const eventAdminAcceptSchema = z.object({
  /** The version shown, so nobody accepts a text they didn't see. */
  agreementVersion: z.number().int().min(1),
  accept: z.literal(true, { error: 'Tick the box to accept the agreement.' }),
});

/** A reason sent to the member or the event's Event Administrator (FR-1.17, FR-4.17). */
export const reasonSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(1, { error: 'Give a reason; it is sent by email.' })
    .max(2000, { error: 'Use at most 2,000 characters.' }),
});

/** Offering an event to another Event Administrator (FR-4.16). */
export const eventTransferSchema = z.object({
  toUserId: z.uuid({ error: 'Choose an Event Administrator.' }),
});

/** Publishing a new version of the Event Administrator agreement (FR-1.19). */
export const AGREEMENT_KINDS = ['event_admin', 'terms', 'privacy'] as const;
export type AgreementKind = (typeof AGREEMENT_KINDS)[number];

export const agreementPublishSchema = z.object({
  /** The Event Administrator agreement (FR-1.15) or the terms of use (FR-21.2). */
  kind: z.enum(AGREEMENT_KINDS).default('event_admin'),
  body: z
    .string()
    .min(1, { error: 'Enter the agreement text.' })
    .max(100_000, { error: 'The text is too long.' }),
});

export interface AgreementVersion extends AgreementText {
  id: string;
  /** Who published it; null for the version installed with HamComms. */
  publishedBy: string | null;
  /** How many members have accepted it. */
  acceptedCount: number;
}

/** An event someone offered you (FR-4.16). */
export interface TransferOffer {
  id: string;
  event: { id: string; name: string; startDate: string };
  /** Who offered it; null if their account is gone. */
  offeredBy: string | null;
  createdAt: string;
}

/** Someone an event can be handed to: an Event Administrator (FR-4.16). */
export interface EventAdminCandidate {
  id: string;
  fullName: string;
  callsign: string | null;
}
