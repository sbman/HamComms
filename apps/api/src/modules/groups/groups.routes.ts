import multipart from '@fastify/multipart';
import {
  callsignSchema,
  emailSchema,
  groupMessageSchema,
  groupSchema,
  reasonSchema,
  type EventSummary,
} from '@hamcomms/shared';
import { and, asc, eq, ilike, inArray, isNull, or, sql } from 'drizzle-orm';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { requireActor } from '../../auth/auth.hooks.ts';
import { can, visibleEventsWhere, type Actor } from '../../auth/permissions.ts';
import {
  eventInvitations,
  events,
  groupMembers,
  groups,
  invitations,
  users,
  type Group,
} from '../../db/schema/index.ts';
import {
  groupInvitedEmail,
  groupMessageEmail,
  groupSuspensionEmail,
  joinRequestEmail,
  visibilityGroupDeletedEmail,
} from '../../email/templates/group-emails.ts';
import { recordAudit, diff } from '../../lib/audit.ts';
import type { RouteDeps } from '../../lib/deps.ts';
import { AppError, conflict, errorResponseSchema, forbidden, notFound } from '../../lib/errors.ts';
import { readUpload } from '../../lib/uploads.ts';
import {
  conflictingEmails,
  createInvitation,
  sendInvitationEmail,
} from '../invitations/invitations.service.ts';
import { getSettings } from '../settings/settings.repository.ts';
import {
  eventAdministrators,
  eventSummarySchema,
  listEventSummaries,
} from '../events/events.service.ts';
import {
  checkClubIdentity,
  directoryWhere,
  groupDetail,
  groupDetailSchema,
  groupMembersFor,
  groupMemberSchema,
  groupSummarySchema,
  loadGroup,
  loadManagedGroup,
  otherManagers,
  toSummaries,
} from './groups.service.ts';

const ok = z.object({ ok: z.literal(true) });
const errors = {
  400: errorResponseSchema,
  403: errorResponseSchema,
  404: errorResponseSchema,
  409: errorResponseSchema,
};
const idParams = z.object({ id: z.uuid() });
const memberParams = z.object({ id: z.uuid(), userId: z.uuid() });
const LOGO_MAX_MB = 1;

/**
 * Groups (FR-17.1–FR-17.14): the directory, a group's page, members and
 * Group Managers, invitations, messages, the logo, and Administrators'
 * suspension and deletion (FR-17.13). Clubs are in clubs.routes.ts.
 */
export const groupRoutes: FastifyPluginAsyncZod<RouteDeps> = async (app, deps) => {
  const { db, config, sendEmail, storage } = deps;
  await app.register(multipart, {
    limits: { files: 1, fields: 0, fileSize: LOGO_MAX_MB * 1024 * 1024 },
  });
  const groupUrl = (id: string) => new URL(`/groups/${id}`, config.APP_URL).toString();

  const audit = (
    actor: Actor,
    group: Group,
    changes: Record<string, unknown>,
    action: 'create' | 'update' | 'delete' = 'update',
  ) =>
    recordAudit(db, actor, {
      action,
      entityType: 'group',
      entityId: group.id,
      label: group.name,
      changes,
    });

  /** Managers' addresses, for join requests. */
  const managerEmails = async (groupId: string) =>
    (
      await db
        .select({ email: users.email })
        .from(groupMembers)
        .innerJoin(users, eq(users.id, groupMembers.userId))
        .where(
          and(
            eq(groupMembers.groupId, groupId),
            eq(groupMembers.role, 'manager'),
            eq(groupMembers.status, 'active'),
          ),
        )
    ).map((r) => r.email);

  app.get(
    '/groups',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['groups'],
        summary: 'The group directory, searched by name and region; or your own groups (FR-17.8)',
        querystring: z.object({
          q: z.string().trim().max(100).optional(),
          mine: z.stringbool().optional(),
        }),
        response: { 200: z.object({ groups: z.array(groupSummarySchema) }) },
      },
    },
    async (request) => {
      const actor = requireActor(request);
      const { q, mine } = request.query;
      const pattern = q ? `%${q.replace(/[%_\\]/g, '\\$&')}%` : undefined;
      const myIds = mine
        ? (
            await db
              .select({ id: groupMembers.groupId })
              .from(groupMembers)
              .where(eq(groupMembers.userId, actor.userId))
          ).map((r) => r.id)
        : null;
      if (myIds && myIds.length === 0) return { groups: [] };
      const rows = await db
        .select()
        .from(groups)
        .where(
          and(
            myIds ? inArray(groups.id, myIds) : undefined,
            // FR-17.13, FR-17.5: suspended and invite-only groups are hidden from outsiders.
            directoryWhere(actor),
            pattern
              ? or(
                  ilike(groups.name, pattern),
                  ilike(groups.regionName, pattern),
                  ilike(groups.county, pattern),
                  ilike(groups.countryCode, pattern),
                )
              : undefined,
          ),
        )
        .orderBy(asc(sql`lower(${groups.name})`));
      return { groups: await toSummaries(db, actor, rows) };
    },
  );

  app.post(
    '/groups',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['groups'],
        summary: 'Start a team; you become its first Group Manager (FR-17.2)',
        body: groupSchema,
        response: { 201: z.object({ id: z.string() }), ...errors },
      },
    },
    async (request, reply) => {
      const actor = requireActor(request);
      if (!can.createGroups(actor)) throw forbidden('Only Event Administrators can start groups.');
      await checkClubIdentity(db, { name: request.body.name }, null);
      const group = await db.transaction(async (tx) => {
        const [created] = await tx.insert(groups).values(request.body).returning();
        await tx
          .insert(groupMembers)
          .values({ groupId: created!.id, userId: actor.userId, role: 'manager' });
        return created!;
      });
      await audit(actor, group, {}, 'create');
      return reply.status(201).send({ id: group.id });
    },
  );

  app.get(
    '/groups/:id',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['groups'],
        summary: 'A group’s page (FR-17.8)',
        params: idParams,
        response: { 200: z.object({ group: groupDetailSchema }), ...errors },
      },
    },
    async (request) => {
      const actor = requireActor(request);
      const group = await loadGroup(db, actor, request.params.id);
      return { group: await groupDetail(db, actor, group) };
    },
  );

  app.put(
    '/groups/:id',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['groups'],
        summary:
          'Change a group’s details; a club’s name changes only with an Administrator’s approval (FR-17.3, FR-17.20)',
        params: idParams,
        body: groupSchema,
        response: { 200: ok, ...errors },
      },
    },
    async (request) => {
      const actor = requireActor(request);
      const group = await loadManagedGroup(db, actor, request.params.id);
      if (
        group.kind === 'club' &&
        request.body.name !== group.name &&
        !can.superviseGroups(actor)
      ) {
        const message =
          'A verified club’s name changes only with an Administrator’s approval: apply for the change instead.';
        throw new AppError(409, 'CLUB_RENAME_NEEDS_APPROVAL', message, { name: message });
      }
      await checkClubIdentity(db, { name: request.body.name }, group.id);
      const [after] = await db
        .update(groups)
        .set(request.body)
        .where(eq(groups.id, group.id))
        .returning();
      const changes = diff(group, after!, [
        'name',
        'description',
        'countryCode',
        'regionName',
        'county',
        'website',
        'contactEmail',
        'joinPolicy',
      ]);
      if (Object.keys(changes).length > 0) await audit(actor, after!, changes);
      return { ok: true as const };
    },
  );

  app.get(
    '/groups/:id/events',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['groups'],
        summary:
          'Upcoming events the group owns or is limited to, that the viewer can see (FR-17.8, FR-17.11)',
        params: idParams,
        response: { 200: z.object({ events: z.array(eventSummarySchema) }), ...errors },
      },
    },
    async (request): Promise<{ events: EventSummary[] }> => {
      const actor = requireActor(request);
      const group = await loadGroup(db, actor, request.params.id);
      const today = new Date().toISOString().slice(0, 10);
      return {
        events: await listEventSummaries(
          db,
          actor,
          and(
            or(eq(events.ownerGroupId, group.id), eq(events.visibleGroupId, group.id)),
            isNull(events.archivedAt),
            sql`${events.endDate} >= ${today}`,
            visibleEventsWhere(actor),
          ),
        ),
      };
    },
  );

  app.get(
    '/groups/:id/members',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['groups'],
        summary: 'The group’s members, for its members (FR-17.9)',
        params: idParams,
        response: { 200: z.object({ members: z.array(groupMemberSchema) }), ...errors },
      },
    },
    async (request) => {
      const actor = requireActor(request);
      const group = await loadGroup(db, actor, request.params.id);
      if (
        !can.viewGroupMembers(actor, group.id) &&
        !can.manageGroup(actor, group.id) &&
        !can.superviseGroups(actor)
      )
        throw forbidden('Only the group’s members can see who belongs to it.');
      return { members: await groupMembersFor(db, actor, group) };
    },
  );

  app.post(
    '/groups/:id/membership',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['groups'],
        summary:
          'Join a group: at once if it is open, otherwise ask; or accept an invitation (FR-17.5, FR-17.6)',
        params: idParams,
        response: {
          200: z.object({ status: z.enum(['active', 'pending']) }),
          ...errors,
        },
      },
    },
    async (request) => {
      const actor = requireActor(request);
      if (actor.kind !== 'operator') throw forbidden('Event Organizer accounts don’t join groups.');
      const group = await loadGroup(db, actor, request.params.id);
      if (group.suspendedAt) throw conflict('This group is suspended.');
      const [existing] = await db
        .select()
        .from(groupMembers)
        .where(and(eq(groupMembers.groupId, group.id), eq(groupMembers.userId, actor.userId)));
      if (existing?.status === 'active') return { status: 'active' as const };
      if (existing?.status === 'pending') return { status: 'pending' as const };
      // FR-17.5: an invite-only group takes only the people it invited.
      if (group.joinPolicy === 'invite' && existing?.status !== 'invited')
        throw forbidden('This group is invite only: a Group Manager has to invite you.');
      const status: 'active' | 'pending' =
        existing?.status === 'invited' || group.joinPolicy === 'open' ? 'active' : 'pending';
      await db
        .insert(groupMembers)
        .values({ groupId: group.id, userId: actor.userId, status })
        .onConflictDoUpdate({
          target: [groupMembers.groupId, groupMembers.userId],
          set: { status },
        });
      if (status === 'pending')
        for (const to of await managerEmails(group.id))
          await sendEmail({
            to,
            ...joinRequestEmail({
              groupName: group.name,
              who: actor.fullName,
              url: groupUrl(group.id),
            }),
          });
      await audit(actor, group, { joined: status });
      return { status };
    },
  );

  app.delete(
    '/groups/:id/membership',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['groups'],
        summary: 'Leave a group, withdraw a request to join, or decline an invitation (FR-17.7)',
        params: idParams,
        response: { 200: ok, ...errors },
      },
    },
    async (request) => {
      const actor = requireActor(request);
      const group = await loadGroup(db, actor, request.params.id);
      const [member] = await db
        .select()
        .from(groupMembers)
        .where(and(eq(groupMembers.groupId, group.id), eq(groupMembers.userId, actor.userId)));
      if (!member) return { ok: true as const };
      // FR-17.4: the last Group Manager appoints another first.
      if (member.role === 'manager' && (await otherManagers(db, group.id, actor.userId)) === 0)
        throw conflict(
          'You are the group’s only Group Manager. Make someone else a Group Manager first.',
        );
      await db
        .delete(groupMembers)
        .where(and(eq(groupMembers.groupId, group.id), eq(groupMembers.userId, actor.userId)));
      await audit(actor, group, { left: actor.fullName });
      return { ok: true as const };
    },
  );

  app.put(
    '/groups/:id/membership/notify',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['groups'],
        summary: 'Be emailed, or not, when the group opens an event for requests (FR-17.14)',
        params: idParams,
        body: z.object({ notifyEvents: z.boolean() }),
        response: { 200: ok, ...errors },
      },
    },
    async (request) => {
      const actor = requireActor(request);
      const changed = await db
        .update(groupMembers)
        .set({ notifyEvents: request.body.notifyEvents })
        .where(
          and(
            eq(groupMembers.groupId, request.params.id),
            eq(groupMembers.userId, actor.userId),
            eq(groupMembers.status, 'active'),
          ),
        )
        .returning({ userId: groupMembers.userId });
      if (changed.length === 0) throw notFound('You aren’t a member of this group.');
      return { ok: true as const };
    },
  );

  app.post(
    '/groups/:id/members/:userId/approve',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['groups'],
        summary: 'Approve a request to join (FR-17.5)',
        params: memberParams,
        response: { 200: ok, ...errors },
      },
    },
    async (request) => {
      const actor = requireActor(request);
      const group = await loadManagedGroup(db, actor, request.params.id);
      const approved = await db
        .update(groupMembers)
        .set({ status: 'active' })
        .where(
          and(
            eq(groupMembers.groupId, group.id),
            eq(groupMembers.userId, request.params.userId),
            eq(groupMembers.status, 'pending'),
          ),
        )
        .returning({ userId: groupMembers.userId });
      if (approved.length === 0) throw notFound('No request to join from that person.');
      await audit(actor, group, { approved: request.params.userId });
      return { ok: true as const };
    },
  );

  app.delete(
    '/groups/:id/members/:userId',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['groups'],
        summary: 'Remove a member, decline a request to join, or withdraw an invitation (FR-17.7)',
        params: memberParams,
        response: { 200: ok, ...errors },
      },
    },
    async (request) => {
      const actor = requireActor(request);
      const group = await loadManagedGroup(db, actor, request.params.id);
      const { userId } = request.params;
      const [member] = await db
        .select()
        .from(groupMembers)
        .where(and(eq(groupMembers.groupId, group.id), eq(groupMembers.userId, userId)));
      if (!member) throw notFound('They aren’t in this group.');
      if (member.role === 'manager' && (await otherManagers(db, group.id, userId)) === 0)
        throw conflict('A group always has a Group Manager. Make someone else one first.');
      await db
        .delete(groupMembers)
        .where(and(eq(groupMembers.groupId, group.id), eq(groupMembers.userId, userId)));
      await audit(actor, group, { removed: userId });
      return { ok: true as const };
    },
  );

  app.put(
    '/groups/:id/members/:userId/role',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['groups'],
        summary:
          'Make a member a Group Manager, or an ordinary member; Group Managers must run events (FR-17.3, FR-17.4)',
        params: memberParams,
        body: z.object({ role: z.enum(['member', 'manager']) }),
        response: { 200: ok, ...errors },
      },
    },
    async (request) => {
      const actor = requireActor(request);
      const group = await loadManagedGroup(db, actor, request.params.id);
      const { userId } = request.params;
      const { role } = request.body;
      const [row] = await db
        .select({ member: groupMembers, user: users })
        .from(groupMembers)
        .innerJoin(users, eq(users.id, groupMembers.userId))
        .where(and(eq(groupMembers.groupId, group.id), eq(groupMembers.userId, userId)));
      if (!row || row.member.status !== 'active')
        throw notFound('They aren’t a member of this group.');
      if (role === 'manager' && !row.user.isEventAdmin && !row.user.isAdmin)
        throw new AppError(
          400,
          'NOT_AN_EVENT_ADMINISTRATOR',
          'Only Event Administrators can be Group Managers. They can become one from their Profile.',
        );
      if (
        role === 'member' &&
        row.member.role === 'manager' &&
        (await otherManagers(db, group.id, userId)) === 0
      )
        throw conflict('A group always has a Group Manager. Make someone else one first.');
      await db
        .update(groupMembers)
        .set({ role })
        .where(and(eq(groupMembers.groupId, group.id), eq(groupMembers.userId, userId)));
      await audit(actor, group, {
        [role === 'manager' ? 'managerAdded' : 'managerRemoved']: row.user.fullName,
      });
      return { ok: true as const };
    },
  );

  app.post(
    '/groups/:id/invitations',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['groups'],
        summary:
          'Invite people to the group: members by callsign or email; people who aren’t members yet by email, to HamComms and the group at once (FR-17.6, FR-3.13)',
        params: idParams,
        body: z.object({ people: z.array(z.string().trim().min(1).max(254)).min(1).max(100) }),
        response: {
          201: z.object({ invited: z.number(), newPeople: z.number() }),
          ...errors,
          429: errorResponseSchema,
        },
      },
    },
    async (request, reply) => {
      const actor = requireActor(request);
      const group = await loadManagedGroup(db, actor, request.params.id);
      const fields: Record<string, string> = {};
      const members: (typeof users.$inferSelect)[] = [];
      const newPeople: string[] = [];
      for (const [i, raw] of request.body.people.entries()) {
        const line = raw.trim();
        const asEmail = emailSchema.safeParse(line);
        const asCallsign = callsignSchema.safeParse(line);
        const [user] = line.includes('@')
          ? asEmail.success
            ? await db
                .select()
                .from(users)
                .where(sql`lower(${users.email}) = ${asEmail.data}`)
            : []
          : asCallsign.success
            ? await db.select().from(users).where(eq(users.callsign, asCallsign.data))
            : [];
        if (user) {
          if (user.kind !== 'operator' || user.deactivatedAt || user.archivedAt)
            fields[`people.${i}`] = `${line} can’t join groups.`;
          else members.push(user);
        } else if (line.includes('@') && asEmail.success) newPeople.push(asEmail.data);
        else
          fields[`people.${i}`] = line.includes('@')
            ? `${line} isn’t a valid email address.`
            : `No member has the callsign ${line.toUpperCase()}. Invite them by email instead.`;
      }
      if (Object.keys(fields).length > 0)
        throw new AppError(400, 'VALIDATION_ERROR', 'Some people can’t be invited.', fields);
      if (newPeople.length > 0) await checkNewPeople(actor, newPeople.length);

      const existing = new Set(
        members.length
          ? (
              await db
                .select({ userId: groupMembers.userId })
                .from(groupMembers)
                .where(
                  and(
                    eq(groupMembers.groupId, group.id),
                    inArray(
                      groupMembers.userId,
                      members.map((u) => u.id),
                    ),
                  ),
                )
            ).map((r) => r.userId)
          : [],
      );
      const fresh = [...new Map(members.map((u) => [u.id, u])).values()].filter(
        (u) => !existing.has(u.id),
      );
      for (const user of fresh) {
        await db.insert(groupMembers).values({
          groupId: group.id,
          userId: user.id,
          status: 'invited',
          invitedBy: actor.userId,
        });
        await sendEmail({
          to: user.email,
          ...groupInvitedEmail({
            groupName: group.name,
            inviter: actor.fullName,
            url: groupUrl(group.id),
          }),
        });
      }
      // FR-3.13: a HamComms invitation that joins them to the group when they accept.
      const { withAccount, alreadyInvited } = await conflictingEmails(db, newPeople);
      let sentNew = 0;
      for (const email of [...new Set(newPeople)]) {
        if (withAccount.has(email) || alreadyInvited.has(email)) continue;
        const { invitation, token } = await createInvitation(db, {
          email,
          role: 'operator',
          eventIds: [],
          invitedBy: actor.userId,
          groupId: group.id,
        });
        await sendInvitationEmail(deps, invitation, token, undefined, group.name);
        sentNew += 1;
      }
      if (fresh.length + sentNew > 0)
        await audit(actor, group, {
          invited: [...fresh.map((u) => u.callsign ?? u.email), ...newPeople],
        });
      return reply.status(201).send({ invited: fresh.length, newPeople: sentNew });
    },
  );

  /**
   * FR-3.13, FR-3.12: inviting people who aren't members yet needs an account
   * old enough to vouch, within the managers' weekly limit (shared with event
   * invitations).
   */
  async function checkNewPeople(actor: Actor, wanted: number) {
    const { eventInvitationsPerWeek, inviteMinAccountDays } = await getSettings(db);
    const [me] = await db
      .select({ createdAt: users.createdAt })
      .from(users)
      .where(eq(users.id, actor.userId));
    if (!me || (Date.now() - me.createdAt.getTime()) / 86_400_000 < inviteMinAccountDays)
      throw new AppError(
        403,
        'ACCOUNT_TOO_NEW',
        `Your account must be ${inviteMinAccountDays} days old before you can invite people who aren’t members yet.`,
      );
    const [{ n } = { n: 0 }] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(invitations)
      .where(
        and(
          eq(invitations.invitedBy, actor.userId),
          sql`${invitations.createdAt} > now() - interval '7 days'`,
          sql`(${invitations.groupId} IS NOT NULL OR EXISTS (SELECT 1 FROM ${eventInvitations} WHERE ${eventInvitations.invitationId} = ${invitations.id}))`,
        ),
      );
    if (n + wanted > eventInvitationsPerWeek)
      throw new AppError(
        429,
        'INVITATION_LIMIT',
        `You can invite up to ${eventInvitationsPerWeek} people who aren’t members yet each week; you have ${Math.max(0, eventInvitationsPerWeek - n)} left.`,
      );
  }

  app.post(
    '/groups/:id/messages',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['groups'],
        summary: 'Email every member of the group (FR-17.12)',
        params: idParams,
        body: groupMessageSchema,
        response: { 200: z.object({ sent: z.number() }), ...errors },
      },
    },
    async (request) => {
      const actor = requireActor(request);
      const group = await loadManagedGroup(db, actor, request.params.id);
      const recipients = await db
        .select({ email: users.email })
        .from(groupMembers)
        .innerJoin(users, eq(users.id, groupMembers.userId))
        .where(
          and(
            eq(groupMembers.groupId, group.id),
            eq(groupMembers.status, 'active'),
            isNull(users.deactivatedAt),
            isNull(users.archivedAt),
          ),
        );
      for (const { email } of recipients)
        await sendEmail({
          to: email,
          replyTo: actor.email,
          ...groupMessageEmail({
            groupName: group.name,
            sender: actor.fullName,
            subject: request.body.subject,
            message: request.body.message,
            url: groupUrl(group.id),
          }),
        });
      await audit(actor, group, { messageSent: request.body.subject });
      return { sent: recipients.length };
    },
  );

  app.get(
    '/groups/:id/logo',
    {
      config: { access: 'authenticated' },
      schema: { tags: ['groups'], summary: 'The group’s logo (FR-17.1)', params: idParams },
    },
    async (request, reply) => {
      const group = await loadGroup(db, requireActor(request), request.params.id);
      if (!group.logoKey || !group.logoContentType) throw notFound('No logo.');
      return reply
        .header('content-type', group.logoContentType)
        .header('cache-control', 'private, max-age=300')
        .send(await storage.get(group.logoKey));
    },
  );

  app.post(
    '/groups/:id/logo',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['groups'],
        summary: 'Upload the group’s logo: PNG, JPEG or WebP, up to 1 MB (FR-17.1)',
        params: idParams,
        consumes: ['multipart/form-data'],
        response: { 200: ok, ...errors, 413: errorResponseSchema, 415: errorResponseSchema },
      },
    },
    async (request) => {
      const actor = requireActor(request);
      const group = await loadManagedGroup(db, actor, request.params.id);
      const { data, contentType, extension } = await readUpload(request, LOGO_MAX_MB);
      // Raster images only: an SVG could carry script.
      if (!['image/png', 'image/jpeg', 'image/webp'].includes(contentType))
        throw new AppError(415, 'FILE_TYPE_NOT_ALLOWED', 'Use a PNG, JPEG or WebP image.');
      const stored = await storage.put(data, { extension });
      await db
        .update(groups)
        .set({ logoKey: stored.key, logoContentType: contentType })
        .where(eq(groups.id, group.id));
      if (group.logoKey) await storage.delete(group.logoKey);
      await audit(actor, group, { logo: group.logoKey ? 'replaced' : 'added' });
      return { ok: true as const };
    },
  );

  app.delete(
    '/groups/:id/logo',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['groups'],
        summary: 'Remove the group’s logo',
        params: idParams,
        response: { 200: ok, ...errors },
      },
    },
    async (request) => {
      const actor = requireActor(request);
      const group = await loadManagedGroup(db, actor, request.params.id);
      if (group.logoKey) {
        await db
          .update(groups)
          .set({ logoKey: null, logoContentType: null })
          .where(eq(groups.id, group.id));
        await storage.delete(group.logoKey);
        await audit(actor, group, { logo: 'removed' });
      }
      return { ok: true as const };
    },
  );

  /** FR-17.13: suspends a group, or lifts its suspension, and tells its Group Managers. */
  async function setSuspension(actor: Actor, id: string, reason: string | null) {
    const group = await loadGroup(db, actor, id);
    await db
      .update(groups)
      .set({ suspendedAt: reason ? new Date() : null, suspensionReason: reason })
      .where(eq(groups.id, group.id));
    await recordAudit(db, actor, {
      action: reason ? 'suspend' : 'unsuspend',
      entityType: 'group',
      entityId: group.id,
      label: group.name,
      ...(reason ? { changes: { reason } } : {}),
    });
    for (const to of await managerEmails(group.id))
      await sendEmail({
        to,
        ...groupSuspensionEmail({
          groupName: group.name,
          suspended: reason !== null,
          ...(reason ? { reason } : {}),
          url: groupUrl(group.id),
        }),
      });
  }

  app.put(
    '/groups/:id/suspension',
    {
      config: { access: 'admin' },
      schema: {
        tags: ['groups'],
        summary: 'Suspend a group, with a reason emailed to its Group Managers (FR-17.13)',
        params: idParams,
        body: reasonSchema,
        response: { 200: ok, ...errors },
      },
    },
    async (request) => {
      await setSuspension(requireActor(request), request.params.id, request.body.reason);
      return { ok: true as const };
    },
  );

  app.delete(
    '/groups/:id/suspension',
    {
      config: { access: 'admin' },
      schema: {
        tags: ['groups'],
        summary: 'Lift a group’s suspension (FR-17.13)',
        params: idParams,
        response: { 200: ok, ...errors },
      },
    },
    async (request) => {
      await setSuspension(requireActor(request), request.params.id, null);
      return { ok: true as const };
    },
  );

  app.delete(
    '/groups/:id',
    {
      config: { access: 'admin' },
      schema: {
        tags: ['groups'],
        summary:
          'Delete a group once its events are transferred or archived; events limited to it become Invite only (FR-17.13, FR-4.22)',
        params: idParams,
        response: { 200: ok, ...errors },
      },
    },
    async (request) => {
      const actor = requireActor(request);
      const group = await loadGroup(db, actor, request.params.id);
      const owned = await db
        .select({ id: events.id })
        .from(events)
        .where(and(eq(events.ownerGroupId, group.id), isNull(events.archivedAt)));
      if (owned.length > 0)
        throw conflict(
          `This group owns ${owned.length} ${owned.length === 1 ? 'event' : 'events'}. Transfer or archive them first.`,
        );
      const limited = await db.select().from(events).where(eq(events.visibleGroupId, group.id));
      await db.transaction(async (tx) => {
        // Archived events keep their history, without an owner.
        await tx
          .update(events)
          .set({ ownerGroupId: null })
          .where(eq(events.ownerGroupId, group.id));
        await tx
          .update(events)
          .set({ visibility: 'invite', visibleGroupId: null })
          .where(eq(events.visibleGroupId, group.id));
        await tx.delete(groups).where(eq(groups.id, group.id));
        await recordAudit(tx, actor, {
          action: 'delete',
          entityType: 'group',
          entityId: group.id,
          label: group.name,
          changes: { eventsMadeInviteOnly: limited.length },
        });
      });
      if (group.logoKey) await storage.delete(group.logoKey);
      for (const event of limited)
        for (const administrator of await eventAdministrators(db, event))
          await sendEmail({
            to: administrator.email,
            ...visibilityGroupDeletedEmail({
              groupName: group.name,
              eventName: event.name,
              url: new URL(`/events/${event.id}`, config.APP_URL).toString(),
            }),
          });
      return { ok: true as const };
    },
  );
};
