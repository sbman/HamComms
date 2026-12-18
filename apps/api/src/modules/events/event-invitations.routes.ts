import {
  callsignSchema,
  emailSchema,
  eventInvitationsCreateSchema,
  type EventInvitationStatus,
  type EventInvitationSummary,
} from '@hamcomms/shared';
import { and, asc, count, eq, gt, inArray, isNull, sql } from 'drizzle-orm';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { requireActor } from '../../auth/auth.hooks.ts';
import { can, type Actor } from '../../auth/permissions.ts';
import {
  eventInvitations,
  eventRequests,
  eventRoles,
  invitations,
  users,
  type Event,
  type User,
} from '../../db/schema/index.ts';
import { eventInvitedEmail } from '../../email/templates/role-emails.ts';
import { recordAudit } from '../../lib/audit.ts';
import type { RouteDeps } from '../../lib/deps.ts';
import { AppError, errorResponseSchema, forbidden, notFound } from '../../lib/errors.ts';
import { createInvitation, sendInvitationEmail } from '../invitations/invitations.service.ts';
import { getSettings } from '../settings/settings.repository.ts';
import { eventAdministrators, idParams, loadEvent, loadManagedEvent } from './events.service.ts';

const errors = {
  400: errorResponseSchema,
  403: errorResponseSchema,
  404: errorResponseSchema,
  409: errorResponseSchema,
};

const summarySchema = z.object({
  id: z.string(),
  email: z.string().nullable(),
  person: z
    .object({ id: z.string(), fullName: z.string(), callsign: z.string().nullable() })
    .nullable(),
  newMember: z.boolean(),
  status: z.enum(['invited', 'requested', 'declined', 'withdrawn']),
  invitedBy: z.string().nullable(),
  createdAt: z.string(),
});

/** What one line of the invite form means: a member, or a new person's address. */
type Target =
  { kind: 'member'; user: User; line: string } | { kind: 'new'; email: string; line: string };

const WEEK_MS = 7 * 86_400_000;

/**
 * Invitations to work an event (FR-4.20, FR-4.21): event managers invite
 * existing members by callsign or email, or new people by email (an account
 * invitation that also invites them to the event). Invited operators see the
 * event whatever its visibility (TR-5.21).
 */
export const eventInvitationRoutes: FastifyPluginAsyncZod<RouteDeps> = async (app, deps) => {
  const { db, config, sendEmail } = deps;
  const eventUrl = (id: string) => new URL(`/events/${id}`, config.APP_URL).toString();

  /** The event, for its managers to see the invitations; archived ones too, read-only. */
  async function loadForManagers(actor: Actor, id: string): Promise<Event> {
    const event = await loadEvent(db, actor, id);
    if (!can.manageEvent(actor, event.id)) throw forbidden();
    return event;
  }

  app.get(
    '/:id/invitations',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['events'],
        summary: 'Who has been invited to work the event, with each invitation’s status (FR-4.21)',
        params: idParams,
        response: { 200: z.object({ invitations: z.array(summarySchema) }), ...errors },
      },
    },
    async (request): Promise<{ invitations: EventInvitationSummary[] }> => {
      const event = await loadForManagers(requireActor(request), request.params.id);
      const inviter = sql<
        string | null
      >`(select full_name from users where users.id = ${eventInvitations.invitedBy})`;
      const rows = await db
        .select({ invitation: eventInvitations, person: users, inviterName: inviter })
        .from(eventInvitations)
        .leftJoin(users, eq(users.id, eventInvitations.userId))
        .where(eq(eventInvitations.eventId, event.id))
        .orderBy(asc(eventInvitations.createdAt));
      const userIds = rows.flatMap((r) => (r.person ? [r.person.id] : []));
      const requested = new Set(
        userIds.length
          ? (
              await db
                .select({ userId: eventRequests.userId })
                .from(eventRequests)
                .where(
                  and(eq(eventRequests.eventId, event.id), inArray(eventRequests.userId, userIds)),
                )
            ).map((r) => r.userId)
          : [],
      );
      return {
        invitations: rows.map(({ invitation, person, inviterName }) => {
          const status: EventInvitationStatus = invitation.withdrawnAt
            ? 'withdrawn'
            : person && requested.has(person.id)
              ? 'requested'
              : invitation.declinedAt
                ? 'declined'
                : 'invited';
          return {
            id: invitation.id,
            // FR-7.10, FR-8.5: a member's address isn't shown, only a new person's.
            email: person ? null : invitation.email,
            person: person
              ? { id: person.id, fullName: person.fullName, callsign: person.callsign }
              : null,
            newMember: person === null,
            status,
            invitedBy: inviterName,
            createdAt: invitation.createdAt.toISOString(),
          };
        }),
      };
    },
  );

  /** Works out who each line means, or why it can't be used (as `people.<n>` field errors). */
  async function resolve(event: Event, lines: string[]) {
    const fields: Record<string, string> = {};
    const targets: Target[] = [];
    const managers = new Set([
      ...(await eventAdministrators(db, event)).map((a) => a.id),
      ...(
        await db
          .select({ userId: eventRoles.userId })
          .from(eventRoles)
          .where(and(eq(eventRoles.eventId, event.id), eq(eventRoles.role, 'coordinator')))
      ).map((r) => r.userId),
    ]);
    const open = await db
      .select({ userId: eventInvitations.userId, email: eventInvitations.email })
      .from(eventInvitations)
      .where(
        and(
          eq(eventInvitations.eventId, event.id),
          isNull(eventInvitations.withdrawnAt),
          isNull(eventInvitations.declinedAt),
        ),
      );
    const invitedUsers = new Set(open.map((o) => o.userId));
    const invitedEmails = new Set(open.map((o) => o.email.toLowerCase()));
    const seen = new Set<string>();

    for (const [i, raw] of lines.entries()) {
      const line = raw.trim();
      const key = `people.${i}`;
      const asEmail = emailSchema.safeParse(line);
      let user: User | undefined;
      if (line.includes('@')) {
        if (!asEmail.success) {
          fields[key] = `${line} isn’t a valid email address.`;
          continue;
        }
        [user] = await db
          .select()
          .from(users)
          .where(sql`lower(${users.email}) = ${asEmail.data}`);
      } else {
        const callsign = callsignSchema.safeParse(line);
        if (!callsign.success) {
          fields[key] = `${line} isn’t a callsign or an email address.`;
          continue;
        }
        [user] = await db.select().from(users).where(eq(users.callsign, callsign.data));
        if (!user) {
          fields[key] =
            `No member has the callsign ${callsign.data}. Invite them by email instead.`;
          continue;
        }
      }
      const identity = user ? user.id : asEmail.data!;
      if (seen.has(identity)) continue;
      seen.add(identity);
      if (user) {
        if (user.kind !== 'operator')
          fields[key] = `${line} is an Event Organizer account; link it on the Overview instead.`;
        else if (user.deactivatedAt || user.archivedAt)
          fields[key] = `${line}’s account isn’t active.`;
        else if (managers.has(user.id))
          fields[key] = `${user.fullName} already manages this event.`;
        else if (invitedUsers.has(user.id)) fields[key] = `${user.fullName} is already invited.`;
        else targets.push({ kind: 'member', user, line });
      } else if (invitedEmails.has(asEmail.data!)) {
        fields[key] = `${asEmail.data} is already invited.`;
      } else {
        targets.push({ kind: 'new', email: asEmail.data!, line });
      }
    }
    return { fields, targets };
  }

  /**
   * FR-4.20, FR-3.12: inviting new people needs an account old enough to vouch,
   * and stays within the weekly limit for event invitations.
   */
  async function checkNewPeopleAllowed(actor: Actor, count_: number) {
    if (count_ === 0) return;
    const { eventInvitationsPerWeek, inviteMinAccountDays } = await getSettings(db);
    const [me] = await db
      .select({ createdAt: users.createdAt })
      .from(users)
      .where(eq(users.id, actor.userId));
    const ageDays = me ? (Date.now() - me.createdAt.getTime()) / 86_400_000 : 0;
    if (ageDays < inviteMinAccountDays)
      throw new AppError(
        403,
        'ACCOUNT_TOO_NEW',
        `Your account must be ${inviteMinAccountDays} days old before you can invite people who aren’t members yet. You can invite members now.`,
      );
    const [{ n } = { n: 0 }] = await db
      .select({ n: count() })
      .from(eventInvitations)
      .where(
        and(
          eq(eventInvitations.invitedBy, actor.userId),
          sql`${eventInvitations.invitationId} IS NOT NULL`,
          gt(eventInvitations.createdAt, new Date(Date.now() - WEEK_MS)),
        ),
      );
    if (n + count_ > eventInvitationsPerWeek)
      throw new AppError(
        429,
        'INVITATION_LIMIT',
        `You can invite up to ${eventInvitationsPerWeek} people who aren’t members yet each week; you have ${Math.max(0, eventInvitationsPerWeek - n)} left this week.`,
      );
  }

  app.post(
    '/:id/invitations',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['events'],
        summary:
          'Invite operators to work the event: members by callsign or email, new people by email (FR-4.20)',
        params: idParams,
        body: eventInvitationsCreateSchema,
        response: {
          201: z.object({ members: z.number(), newPeople: z.number() }),
          ...errors,
          429: errorResponseSchema,
        },
      },
    },
    async (request, reply) => {
      const actor = requireActor(request);
      const event = await loadManagedEvent(db, actor, request.params.id);
      const { fields, targets } = await resolve(event, request.body.people);
      if (Object.keys(fields).length > 0)
        throw new AppError(400, 'VALIDATION_ERROR', 'Some people can’t be invited.', fields);
      const newPeople = targets.filter((t) => t.kind === 'new');
      await checkNewPeopleAllowed(actor, newPeople.length);

      for (const target of targets) {
        if (target.kind === 'member') {
          await db.insert(eventInvitations).values({
            eventId: event.id,
            userId: target.user.id,
            email: target.user.email,
            invitedBy: actor.userId,
          });
          await sendEmail({
            to: target.user.email,
            ...eventInvitedEmail({
              eventName: event.name,
              inviterName: actor.fullName,
              url: eventUrl(event.id),
            }),
          });
          continue;
        }
        // Someone without an account: their HamComms invitation also invites them to
        // the event. One already on its way gets the event added instead (FR-3.5).
        const [pending] = await db
          .select()
          .from(invitations)
          .where(
            and(
              sql`lower(${invitations.email}) = ${target.email}`,
              isNull(invitations.acceptedAt),
              isNull(invitations.revokedAt),
            ),
          );
        let invitationId = pending?.id;
        if (!pending) {
          const { invitation, token } = await createInvitation(db, {
            email: target.email,
            role: 'operator',
            eventIds: [],
            invitedBy: actor.userId,
          });
          invitationId = invitation.id;
          await sendInvitationEmail(deps, invitation, token, event.name);
        }
        await db.insert(eventInvitations).values({
          eventId: event.id,
          invitationId: invitationId!,
          email: target.email,
          invitedBy: actor.userId,
        });
      }
      if (targets.length > 0)
        await recordAudit(db, actor, {
          action: 'update',
          entityType: 'event',
          entityId: event.id,
          label: event.name,
          // A member invited by callsign is recorded by callsign, never by address.
          changes: {
            invited: targets.map((t) =>
              t.kind === 'member' ? (t.user.callsign ?? t.user.fullName) : t.email,
            ),
          },
        });
      return reply.status(201).send({
        members: targets.length - newPeople.length,
        newPeople: newPeople.length,
      });
    },
  );

  app.delete(
    '/:id/invitations/:invitationId',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['events'],
        summary: 'Withdraw an invitation that hasn’t been answered (FR-4.20)',
        params: z.object({ id: z.uuid(), invitationId: z.uuid() }),
        response: { 200: z.object({ ok: z.literal(true) }), ...errors },
      },
    },
    async (request) => {
      const actor = requireActor(request);
      const event = await loadManagedEvent(db, actor, request.params.id);
      const [invitation] = await db
        .select()
        .from(eventInvitations)
        .where(
          and(
            eq(eventInvitations.id, request.params.invitationId),
            eq(eventInvitations.eventId, event.id),
            isNull(eventInvitations.withdrawnAt),
          ),
        );
      if (!invitation) throw notFound('Invitation not found.');
      if (invitation.userId) {
        const [asked] = await db
          .select({ id: eventRequests.id })
          .from(eventRequests)
          .where(
            and(eq(eventRequests.eventId, event.id), eq(eventRequests.userId, invitation.userId)),
          );
        if (asked)
          throw new AppError(
            409,
            'ALREADY_ANSWERED',
            'They have already asked to work the event, so the invitation can’t be withdrawn.',
          );
      }
      await db
        .update(eventInvitations)
        .set({ withdrawnAt: new Date() })
        .where(eq(eventInvitations.id, invitation.id));
      await recordAudit(db, actor, {
        action: 'update',
        entityType: 'event',
        entityId: event.id,
        label: event.name,
        changes: { invitationWithdrawn: invitation.email },
      });
      return { ok: true as const };
    },
  );

  app.post(
    '/:id/invitation/decline',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['events'],
        summary: 'Decline your invitation to work the event (FR-4.21)',
        params: idParams,
        response: { 200: z.object({ ok: z.literal(true) }), ...errors },
      },
    },
    async (request) => {
      const actor = requireActor(request);
      const declined = await db
        .update(eventInvitations)
        .set({ declinedAt: new Date() })
        .where(
          and(
            eq(eventInvitations.eventId, request.params.id),
            eq(eventInvitations.userId, actor.userId),
            isNull(eventInvitations.withdrawnAt),
            isNull(eventInvitations.declinedAt),
          ),
        )
        .returning({ id: eventInvitations.id });
      if (declined.length === 0) throw notFound('You have no open invitation to this event.');
      return { ok: true as const };
    },
  );
};
