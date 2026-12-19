import {
  acceptInvitationSchema,
  createInvitationsSchema,
  INVITATION_EMAIL_MISMATCH,
  invitationPasswordSchema,
  INVITATION_ROLES,
  ROLE_LABELS,
} from '@hamcomms/shared';
import { and, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { requireActor } from '../../auth/auth.hooks.ts';
import { okSchema, sessionResponseSchema } from '../../auth/auth.schemas.ts';
import { signIn } from '../../auth/auth.service.ts';
import { hashPassword, passwordProblem } from '../../auth/passwords.ts';
import { can, type Actor } from '../../auth/permissions.ts';
import {
  agreementAcceptances,
  eventInvitations,
  eventRoles,
  groupMembers,
  events,
  invitationEvents,
  invitations,
  users,
} from '../../db/schema/index.ts';
import { currentAgreement } from '../../auth/standing.ts';
import { noteHelperMatch } from '../helpers/helpers.service.ts';
import { roundCoordinate } from '../profile/profile.service.ts';
import { recordAudit } from '../../lib/audit.ts';
import { authRateLimit, type RouteDeps } from '../../lib/deps.ts';
import { AppError, conflict, errorResponseSchema, forbidden, notFound } from '../../lib/errors.ts';
import { getSettings } from '../settings/settings.repository.ts';
import {
  conflictingEmails,
  createInvitation,
  findOpenInvitation,
  invitationStatus,
  eventsForInvitations,
  refreshInvitationToken,
  sendInvitationEmail,
} from './invitations.service.ts';

const invitationSummarySchema = z.object({
  id: z.string(),
  email: z.string(),
  role: z.enum(INVITATION_ROLES),
  status: z.enum(['pending', 'accepted', 'expired', 'revoked']),
  events: z.array(z.object({ id: z.string(), name: z.string() })),
  invitedBy: z.string().nullable(),
  createdAt: z.string(),
  expiresAt: z.string(),
});

const idParams = z.object({ id: z.uuid() });

const invalidLink = () =>
  new AppError(
    404,
    'INVITATION_INVALID',
    'This invitation link is invalid or has expired. Ask the person who invited you to send a new one.',
  );

/** Invitations (FR-3). */
export const invitationRoutes: FastifyPluginAsyncZod<RouteDeps> = async (app, deps) => {
  const { db, config, breachCheck } = deps;

  async function loadForManagement(actor: Actor, id: string) {
    const [invitation] = await db.select().from(invitations).where(eq(invitations.id, id));
    if (!invitation) throw notFound('Invitation not found.');
    if (!can.manageInvitation(actor, invitation)) throw forbidden();
    if (invitationStatus(invitation) === 'accepted' || invitation.revokedAt) {
      throw conflict('This invitation has already been accepted or revoked.');
    }
    return invitation;
  }

  app.get(
    '/',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['invitations'],
        summary: 'List invitations (FR-3.6, FR-3.10)',
        response: { 200: z.object({ invitations: z.array(invitationSummarySchema) }) },
      },
    },
    async (request) => {
      const actor = requireActor(request);
      if (!can.viewInvitations(actor)) throw forbidden();

      const inviter = sql<
        string | null
      >`(select full_name from users where users.id = ${invitations.invitedBy})`;
      const rows = await db
        .select({ invitation: invitations, inviterName: inviter })
        .from(invitations)
        .where(actor.isAdmin ? undefined : eq(invitations.invitedBy, actor.userId))
        .orderBy(desc(invitations.createdAt));
      const eventsById = await eventsForInvitations(
        db,
        rows.map((r) => r.invitation.id),
      );

      return {
        invitations: rows.map(({ invitation, inviterName }) => ({
          id: invitation.id,
          email: invitation.email,
          role: invitation.role,
          status: invitationStatus(invitation),
          events: eventsById.get(invitation.id) ?? [],
          invitedBy: inviterName,
          createdAt: invitation.createdAt.toISOString(),
          expiresAt: invitation.expiresAt.toISOString(),
        })),
      };
    },
  );

  /** FR-3.12: a member's account age and weekly limit for inviting Operators. */
  async function checkMemberInvitations(actor: Actor, wanted: number) {
    const { memberInvitationsPerWeek, inviteMinAccountDays } = await getSettings(db);
    const [me] = await db
      .select({ createdAt: users.createdAt })
      .from(users)
      .where(eq(users.id, actor.userId));
    const ageDays = me ? (Date.now() - me.createdAt.getTime()) / 86_400_000 : 0;
    if (ageDays < inviteMinAccountDays)
      throw new AppError(
        403,
        'ACCOUNT_TOO_NEW',
        `Your account must be ${inviteMinAccountDays} days old before you can invite people.`,
      );
    // Member invitations only: not event or group invitations, which have their own limit.
    const [{ n } = { n: 0 }] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(invitations)
      .where(
        and(
          eq(invitations.invitedBy, actor.userId),
          eq(invitations.role, 'operator'),
          isNull(invitations.groupId),
          sql`${invitations.createdAt} > now() - interval '7 days'`,
          sql`NOT EXISTS (SELECT 1 FROM ${eventInvitations} WHERE ${eventInvitations.invitationId} = ${invitations.id})`,
        ),
      );
    if (n + wanted > memberInvitationsPerWeek)
      throw new AppError(
        429,
        'INVITATION_LIMIT',
        `You can invite up to ${memberInvitationsPerWeek} people a week; you have ${Math.max(0, memberInvitationsPerWeek - n)} left this week.`,
      );
  }

  app.post(
    '/',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['invitations'],
        summary: 'Invite one or more people (FR-3.1, FR-3.9, FR-3.10)',
        body: createInvitationsSchema,
        response: {
          201: z.object({ created: z.number() }),
          400: errorResponseSchema,
          403: errorResponseSchema,
          409: errorResponseSchema,
          429: errorResponseSchema,
        },
      },
    },
    async (request, reply) => {
      const actor = requireActor(request);
      const { role } = request.body;
      const emails = [...new Set(request.body.emails)];
      const eventIds = role === 'organizer' ? [...new Set(request.body.eventIds)] : [];

      if (role === 'organizer' && eventIds.length === 0) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Choose at least one event.', {
          eventIds: 'Choose at least one event for this Event Organizer.',
        });
      }
      if (!can.invite(actor, role, eventIds)) {
        throw forbidden(
          role === 'organizer'
            ? 'You can invite Event Organizers only to events you manage.'
            : 'Only Administrators can invite Administrators.',
        );
      }
      // FR-3.12: members invite Operators once their account is old enough, within a weekly limit.
      if (role === 'operator' && !actor.isAdmin) await checkMemberInvitations(actor, emails.length);
      if (role === 'organizer') {
        const found = await db
          .select({ id: events.id })
          .from(events)
          .where(and(inArray(events.id, eventIds), isNull(events.archivedAt)));
        if (found.length !== eventIds.length) throw notFound('One or more events were not found.');
      }

      // FR-3.5: no invitations to existing accounts, and one open invitation per address.
      const { withAccount, alreadyInvited } = await conflictingEmails(db, emails);
      // NFR-2.9: only Administrators (who see every account) are told which
      // addresses already have one; for others those are skipped silently, so
      // the form can't be used to find out who is a member.
      if (actor.isAdmin) {
        const fields: Record<string, string> = {};
        emails.forEach((email, i) => {
          if (withAccount.has(email)) fields[`emails.${i}`] = `${email} already has an account.`;
          else if (alreadyInvited.has(email)) {
            fields[`emails.${i}`] = `${email} already has an open invitation; resend it instead.`;
          }
        });
        if (Object.keys(fields).length > 0) {
          throw new AppError(409, 'ALREADY_INVITED', 'Some addresses can’t be invited.', fields);
        }
      }

      for (const email of emails) {
        if (withAccount.has(email) || alreadyInvited.has(email)) continue;
        const { invitation, token } = await createInvitation(db, {
          email,
          role,
          eventIds,
          invitedBy: actor.userId,
          // FR-18.9: an Administrator's invitation approves; a member's vouches.
          approvalMethod: actor.isAdmin ? 'admin' : 'invitation',
        });
        await sendInvitationEmail(deps, invitation, token);
        await recordAudit(db, actor, {
          action: 'create',
          entityType: 'invitation',
          entityId: invitation.id,
          label: email,
          changes: { role, ...(eventIds.length > 0 && { eventIds }) },
        });
      }
      return reply.status(201).send({ created: emails.length });
    },
  );

  app.post(
    '/:id/resend',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['invitations'],
        summary: 'Send a new link; the old one stops working (FR-3.6)',
        params: idParams,
        response: {
          200: z.object({ ok: z.literal(true) }),
          403: errorResponseSchema,
          409: errorResponseSchema,
        },
      },
    },
    async (request) => {
      const actor = requireActor(request);
      await loadForManagement(actor, request.params.id);
      const { invitation, token } = await refreshInvitationToken(db, request.params.id);
      await sendInvitationEmail(deps, invitation, token);
      await recordAudit(db, actor, {
        action: 'update',
        entityType: 'invitation',
        entityId: invitation.id,
        label: invitation.email,
        changes: { resent: true },
      });
      return { ok: true as const };
    },
  );

  app.post(
    '/:id/revoke',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['invitations'],
        summary: 'Revoke an invitation (FR-3.6)',
        params: idParams,
        response: {
          200: z.object({ ok: z.literal(true) }),
          403: errorResponseSchema,
          409: errorResponseSchema,
        },
      },
    },
    async (request) => {
      const actor = requireActor(request);
      const invitation = await loadForManagement(actor, request.params.id);
      await db
        .update(invitations)
        .set({ revokedAt: new Date() })
        .where(eq(invitations.id, request.params.id));
      await recordAudit(db, actor, {
        action: 'delete',
        entityType: 'invitation',
        entityId: request.params.id,
        label: invitation.email,
        changes: { revoked: true },
      });
      return { ok: true as const };
    },
  );

  app.get(
    '/lookup',
    {
      config: { access: 'public', rateLimit: authRateLimit(config) },
      schema: {
        tags: ['invitations'],
        summary: 'Details for an invitation link, shown on the acceptance page',
        querystring: z.object({ token: z.string().min(1) }),
        response: {
          200: z.object({
            email: z.string(),
            role: z.enum(INVITATION_ROLES),
            roleLabel: z.string(),
            organizationName: z.string(),
            events: z.array(z.object({ id: z.string(), name: z.string() })),
            expiresAt: z.string(),
            /** For the T-shirt size choice on the profile screen (FR-7.3). */
            tshirtSizes: z.array(z.string()),
            /** FR-16.2: from an import, offered on the profile screen. */
            fullName: z.string().nullable(),
            callsign: z.string().nullable(),
          }),
          404: errorResponseSchema,
        },
      },
    },
    async (request) => {
      const invitation = await findOpenInvitation(db, request.query.token);
      if (!invitation) throw invalidLink();
      const { organizationName, tshirtSizes } = await getSettings(db);
      const eventsById = await eventsForInvitations(db, [invitation.id]);
      return {
        tshirtSizes,
        email: invitation.email,
        role: invitation.role,
        roleLabel: ROLE_LABELS[invitation.role],
        organizationName,
        events: eventsById.get(invitation.id) ?? [],
        expiresAt: invitation.expiresAt.toISOString(),
        fullName: invitation.fullName,
        callsign: invitation.callsign,
      };
    },
  );

  app.post(
    '/check-password',
    {
      config: { access: 'public', rateLimit: authRateLimit(config) },
      schema: {
        tags: ['invitations'],
        summary:
          'Check a new password before the profile screen of accepting an invitation (TR-5.5)',
        body: invitationPasswordSchema,
        response: { 200: okSchema, 400: errorResponseSchema, 404: errorResponseSchema },
      },
    },
    async (request) => {
      const { token, email, password } = request.body;
      const invitation = await findOpenInvitation(db, token);
      if (!invitation) throw invalidLink();
      if (email !== invitation.email.toLowerCase()) {
        throw new AppError(400, 'EMAIL_MISMATCH', INVITATION_EMAIL_MISMATCH, {
          email: INVITATION_EMAIL_MISMATCH,
        });
      }
      // Name and callsign come on the next screen; acceptance checks against them too.
      const problem = await passwordProblem(password, { email: invitation.email }, breachCheck);
      if (problem) throw new AppError(400, 'WEAK_PASSWORD', problem, { password: problem });
      return { ok: true as const };
    },
  );

  app.post(
    '/accept',
    {
      config: { access: 'public', rateLimit: authRateLimit(config) },
      schema: {
        tags: ['invitations'],
        summary: 'Accept an invitation and create the account (FR-3.7, FR-3.8)',
        body: acceptInvitationSchema,
        response: {
          201: sessionResponseSchema,
          400: errorResponseSchema,
          404: errorResponseSchema,
          409: errorResponseSchema,
        },
      },
    },
    async (request, reply) => {
      const {
        token,
        password,
        fullName,
        callsign,
        mobilePhone,
        contactSharing,
        groupContactSharing,
        tshirtSize,
        termsVersion,
      } = request.body;
      const invitation = await findOpenInvitation(db, token);
      if (!invitation) throw invalidLink();

      const isOperator = invitation.role !== 'organizer';
      if (isOperator) {
        const missing: Record<string, string> = {};
        if (!callsign) missing.callsign = 'Enter your callsign.';
        if (!mobilePhone) missing.mobilePhone = 'Enter your mobile phone number.';
        // FR-7.3: chosen from the organization's list.
        const { tshirtSizes } = await getSettings(db);
        if (!tshirtSize) missing.tshirtSize = 'Choose your T-shirt size.';
        else if (!tshirtSizes.includes(tshirtSize))
          missing.tshirtSize = 'Choose a size from the list.';
        if (Object.keys(missing).length > 0) {
          throw new AppError(
            400,
            'VALIDATION_ERROR',
            'Some values are missing or invalid.',
            missing,
          );
        }
      }

      const [taken] = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(sql`lower(${users.email})`, invitation.email.toLowerCase()));
      if (taken)
        throw conflict('An account with this email address already exists. Sign in instead.');
      // FR-7.2, FR-7.19: a callsign, required for operators and optional for Event
      // Organizers, is unique.
      if (callsign) {
        const [sameCallsign] = await db
          .select({ id: users.id })
          .from(users)
          .where(eq(users.callsign, callsign));
        if (sameCallsign) {
          throw new AppError(409, 'CALLSIGN_TAKEN', 'That callsign is already registered.', {
            callsign: 'That callsign is already registered to another account.',
          });
        }
      }

      const problem = await passwordProblem(
        password,
        { email: invitation.email, fullName, callsign },
        breachCheck,
      );
      if (problem) throw new AppError(400, 'WEAK_PASSWORD', problem, { password: problem });

      const passwordHash = await hashPassword(password);
      // FR-21.2: the version of the terms of use they saw must still be the current one.
      const terms = await currentAgreement(db, 'terms');
      if (!terms) throw new Error('No terms of use are installed.');
      if (termsVersion !== terms.version)
        throw new AppError(
          409,
          'TERMS_CHANGED',
          'The terms of use have changed since you opened this page. Reload it and read them again.',
        );
      const user = await db.transaction(async (tx) => {
        const [created] = await tx
          .insert(users)
          .values({
            email: invitation.email.toLowerCase(),
            passwordHash,
            kind: isOperator ? 'operator' : 'organizer',
            isAdmin: invitation.role === 'administrator',
            fullName,
            callsign: callsign || null,
            mobilePhone: isOperator ? mobilePhone : null,
            contactSharing: isOperator ? (contactSharing ?? false) : false,
            groupContactSharing: isOperator ? (groupContactSharing ?? false) : false,
            tshirtSize: isOperator ? (tshirtSize ?? null) : null,
            // FR-18.9: how they were approved.
            approvalMethod: invitation.approvalMethod,
            approvedBy: invitation.approvedBy,
            // FR-7.11, TR-4.13: rounded to about 1 km.
            ...(isOperator && request.body.homeLocation
              ? {
                  homeLabel: request.body.homeLocation.label,
                  homeLatitude: roundCoordinate(request.body.homeLocation.latitude),
                  homeLongitude: roundCoordinate(request.body.homeLocation.longitude),
                  homeCountryCode: request.body.homeLocation.countryCode,
                  homeRegionName: request.body.homeLocation.regionName,
                  homeCounty: request.body.homeLocation.county,
                }
              : {}),
          })
          .returning();
        if (!created) throw new Error('Account was not created.');
        // FR-3.7, FR-21.2: the terms of use they accepted.
        await tx.insert(agreementAcceptances).values({ userId: created.id, agreementId: terms.id });
        // FR-3.13: joining the group that invited them.
        if (invitation.groupId && isOperator)
          await tx
            .insert(groupMembers)
            .values({ groupId: invitation.groupId, userId: created.id })
            .onConflictDoNothing();

        if (invitation.role === 'organizer') {
          const linked = await tx
            .select({ eventId: invitationEvents.eventId })
            .from(invitationEvents)
            .where(eq(invitationEvents.invitationId, invitation.id));
          if (linked.length > 0) {
            await tx.insert(eventRoles).values(
              linked.map(({ eventId }) => ({
                userId: created.id,
                eventId,
                role: 'organizer' as const,
              })),
            );
          }
        }
        // FR-4.20: events they were invited to work are now theirs to see.
        await tx
          .update(eventInvitations)
          .set({ userId: created.id })
          .where(eq(eventInvitations.invitationId, invitation.id));
        await tx
          .update(invitations)
          .set({ acceptedAt: new Date(), acceptedUserId: created.id })
          .where(eq(invitations.id, invitation.id));
        // The new account is the actor: they accepted the invitation themselves.
        await recordAudit(tx, { system: `${fullName} (accepting an invitation)` }, [
          {
            action: 'create',
            entityType: 'user',
            entityId: created.id,
            label: fullName,
            changes: { role: invitation.role },
          },
          {
            action: 'update',
            entityType: 'invitation',
            entityId: invitation.id,
            label: invitation.email,
            changes: { accepted: true },
          },
        ]);
        return created;
      });

      // FR-14.7: a helper's callsign? Their group's managers are asked to confirm.
      await noteHelperMatch(deps, user);
      // FR-3.8: active immediately; sign the new user in.
      const sessionUser = await signIn(db, config, request, reply, user);
      return reply.status(201).send({ user: sessionUser });
    },
  );
};
