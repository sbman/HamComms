import {
  clubApplicationSchema,
  clubDecisionSchema,
  emailSchema,
  reasonSchema,
  type ClubApplicationInput,
  type ClubApplicationView,
} from '@hamcomms/shared';
import { and, desc, eq, isNull } from 'drizzle-orm';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { requireActor } from '../../auth/auth.hooks.ts';
import { can, type Actor } from '../../auth/permissions.ts';
import { hashToken, randomToken } from '../../auth/tokens.ts';
import type { DbOrTx } from '../../db/client.ts';
import {
  clubApplications,
  groupMembers,
  groups,
  users,
  type ClubApplication,
  type Group,
} from '../../db/schema/index.ts';
import {
  clubApplicationEmail,
  clubConfirmationEmail,
  clubDecisionEmail,
  clubStatusRemovedEmail,
} from '../../email/templates/group-emails.ts';
import { recordAudit } from '../../lib/audit.ts';
import { authRateLimit, type RouteDeps } from '../../lib/deps.ts';
import { AppError, conflict, errorResponseSchema, forbidden, notFound } from '../../lib/errors.ts';
import { administratorEmails, checkClubIdentity, loadManagedGroup } from './groups.service.ts';

const ok = z.object({ ok: z.literal(true) });
const errors = {
  400: errorResponseSchema,
  403: errorResponseSchema,
  404: errorResponseSchema,
  409: errorResponseSchema,
};
const idParams = z.object({ id: z.uuid() });

const applicationSchema = z.object({
  id: z.string(),
  kind: z.enum(['new', 'change']),
  status: z.enum(['pending', 'approved', 'declined', 'withdrawn']),
  group: z.object({ id: z.string(), name: z.string(), kind: z.enum(['team', 'club']) }),
  applicant: z.string().nullable(),
  clubName: z.string(),
  clubCallsign: z.string().nullable(),
  website: z.string().nullable(),
  countryCode: z.string().nullable(),
  regionName: z.string().nullable(),
  county: z.string().nullable(),
  representativeName: z.string(),
  representativeRole: z.string(),
  representativeEmail: z.string().nullable(),
  representativePhone: z.string().nullable(),
  note: z.string().nullable(),
  verificationMethod: z.string().nullable(),
  verificationNotes: z.string().nullable(),
  confirmation: z
    .object({
      email: z.string(),
      sentAt: z.string(),
      answer: z.enum(['confirmed', 'denied']).nullable(),
      answeredAt: z.string().nullable(),
    })
    .nullable(),
  decidedBy: z.string().nullable(),
  decidedAt: z.string().nullable(),
  declineReason: z.string().nullable(),
  createdAt: z.string(),
});

async function toView(db: DbOrTx, a: ClubApplication): Promise<ClubApplicationView> {
  const [group] = await db.select().from(groups).where(eq(groups.id, a.groupId));
  const name = async (id: string | null) =>
    id
      ? ((await db.select({ n: users.fullName }).from(users).where(eq(users.id, id)))[0]?.n ?? null)
      : null;
  return {
    id: a.id,
    kind: a.kind,
    status: a.status,
    group: { id: a.groupId, name: group?.name ?? '', kind: group?.kind ?? 'team' },
    applicant: await name(a.applicantId),
    clubName: a.clubName,
    clubCallsign: a.clubCallsign,
    website: a.website,
    countryCode: a.countryCode,
    regionName: a.regionName,
    county: a.county,
    representativeName: a.representativeName,
    representativeRole: a.representativeRole,
    representativeEmail: a.representativeEmail,
    representativePhone: a.representativePhone,
    note: a.note,
    verificationMethod: a.verificationMethod,
    verificationNotes: a.verificationNotes,
    confirmation:
      a.confirmationEmail && a.confirmationSentAt
        ? {
            email: a.confirmationEmail,
            sentAt: a.confirmationSentAt.toISOString(),
            answer: a.confirmationAnswer,
            answeredAt: a.confirmationAnsweredAt?.toISOString() ?? null,
          }
        : null,
    decidedBy: await name(a.decidedBy),
    decidedAt: a.decidedAt?.toISOString() ?? null,
    declineReason: a.declineReason,
    createdAt: a.createdAt.toISOString(),
  };
}

/**
 * Verified clubs (FR-17.15–FR-17.21): applications to become one, or to
 * change a club's name or callsign; the Administrator's verification with the
 * club's representative, helped by a confirmation link; decisions; and
 * removing club status.
 */
export const clubRoutes: FastifyPluginAsyncZod<RouteDeps> = async (
  app,
  { db, config, sendEmail },
) => {
  const url = (path: string) => new URL(path, config.APP_URL).toString();

  /** Records the application and emails the Administrators (FR-17.21). */
  async function submit(actor: Actor, group: Group, input: ClubApplicationInput) {
    await checkClubIdentity(db, { name: input.clubName, callsign: input.clubCallsign }, group.id);
    const [application] = await db
      .insert(clubApplications)
      .values({
        ...input,
        groupId: group.id,
        kind: group.kind === 'club' ? 'change' : 'new',
        applicantId: actor.userId,
      })
      .returning();
    await recordAudit(db, actor, {
      action: 'create',
      entityType: 'club-application',
      groupId: group.id,
      entityId: application!.id,
      label: input.clubName,
      changes: { group: group.name, kind: application!.kind },
    });
    for (const to of await administratorEmails(db))
      await sendEmail({
        to,
        ...clubApplicationEmail({
          clubName: input.clubName,
          applicant: actor.fullName,
          url: url(`/admin/clubs/${application!.id}`),
        }),
      });
    return application!;
  }

  app.post(
    '/club-applications',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['groups'],
        summary:
          'Apply to create a club: the group works as a team until an Administrator approves it (FR-17.16)',
        body: clubApplicationSchema,
        response: { 201: z.object({ groupId: z.string(), id: z.string() }), ...errors },
      },
    },
    async (request, reply) => {
      const actor = requireActor(request);
      if (!can.createGroups(actor)) throw forbidden('Only Event Administrators can start groups.');
      const body = request.body;
      await checkClubIdentity(db, { name: body.clubName, callsign: body.clubCallsign }, null);
      const group = await db.transaction(async (tx) => {
        const [created] = await tx
          .insert(groups)
          .values({
            name: body.clubName,
            website: body.website,
            countryCode: body.countryCode,
            regionName: body.regionName,
            county: body.county,
          })
          .returning();
        await tx
          .insert(groupMembers)
          .values({ groupId: created!.id, userId: actor.userId, role: 'manager' });
        return created!;
      });
      await recordAudit(db, actor, {
        action: 'create',
        entityType: 'group',
        entityId: group.id,
        label: group.name,
      });
      const application = await submit(actor, group, body);
      return reply.status(201).send({ groupId: group.id, id: application.id });
    },
  );

  app.post(
    '/groups/:id/club-application',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['groups'],
        summary:
          'Apply to make a team a verified club, or to change a club’s name or callsign (FR-17.16, FR-17.20)',
        params: idParams,
        body: clubApplicationSchema,
        response: { 201: z.object({ id: z.string() }), ...errors },
      },
    },
    async (request, reply) => {
      const actor = requireActor(request);
      const group = await loadManagedGroup(db, actor, request.params.id);
      if (!can.manageGroup(actor, group.id))
        throw forbidden('Only the group’s Group Managers can apply.');
      const [pending] = await db
        .select({ id: clubApplications.id })
        .from(clubApplications)
        .where(and(eq(clubApplications.groupId, group.id), eq(clubApplications.status, 'pending')));
      if (pending) throw conflict('This group already has an application waiting for review.');
      const application = await submit(actor, group, request.body);
      return reply.status(201).send({ id: application.id });
    },
  );

  app.delete(
    '/groups/:id/club-application',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['groups'],
        summary: 'Withdraw the group’s pending club application',
        params: idParams,
        response: { 200: ok, ...errors },
      },
    },
    async (request) => {
      const actor = requireActor(request);
      const group = await loadManagedGroup(db, actor, request.params.id);
      const withdrawn = await db
        .update(clubApplications)
        .set({ status: 'withdrawn' })
        .where(and(eq(clubApplications.groupId, group.id), eq(clubApplications.status, 'pending')))
        .returning({ id: clubApplications.id });
      if (withdrawn.length === 0) throw notFound('No pending application.');
      return { ok: true as const };
    },
  );

  app.get(
    '/admin/club-applications',
    {
      config: { access: 'admin' },
      schema: {
        tags: ['groups'],
        summary: 'Club applications, pending first (FR-17.21)',
        querystring: z.object({ all: z.stringbool().optional() }),
        response: { 200: z.object({ applications: z.array(applicationSchema) }) },
      },
    },
    async (request) => {
      const rows = await db
        .select()
        .from(clubApplications)
        .where(request.query.all ? undefined : eq(clubApplications.status, 'pending'))
        .orderBy(desc(clubApplications.createdAt));
      return { applications: await Promise.all(rows.map((r) => toView(db, r))) };
    },
  );

  async function loadApplication(id: string) {
    const [application] = await db
      .select()
      .from(clubApplications)
      .where(eq(clubApplications.id, id));
    if (!application) throw notFound('Application not found.');
    return application;
  }

  app.get(
    '/admin/club-applications/:id',
    {
      config: { access: 'admin' },
      schema: {
        tags: ['groups'],
        summary: 'One club application (FR-17.17)',
        params: idParams,
        response: { 200: z.object({ application: applicationSchema }), ...errors },
      },
    },
    async (request) => ({
      application: await toView(db, await loadApplication(request.params.id)),
    }),
  );

  app.post(
    '/admin/club-applications/:id/confirmation',
    {
      config: { access: 'admin' },
      schema: {
        tags: ['groups'],
        summary:
          'Email the club’s representative a link to confirm or deny the application, at an address you found independently (FR-17.18)',
        params: idParams,
        body: z.object({ email: emailSchema }),
        response: { 200: ok, ...errors },
      },
    },
    async (request) => {
      const actor = requireActor(request);
      const application = await loadApplication(request.params.id);
      if (application.status !== 'pending') throw conflict('This application has been decided.');
      const token = randomToken();
      await db
        .update(clubApplications)
        .set({
          confirmationEmail: request.body.email,
          confirmationTokenHash: hashToken(token),
          confirmationSentAt: new Date(),
          confirmationAnswer: null,
          confirmationAnsweredAt: null,
        })
        .where(eq(clubApplications.id, application.id));
      const [group] = await db.select().from(groups).where(eq(groups.id, application.groupId));
      const [applicant] = application.applicantId
        ? await db.select().from(users).where(eq(users.id, application.applicantId))
        : [];
      await sendEmail({
        to: request.body.email,
        ...clubConfirmationEmail({
          clubName: application.clubName,
          applicant: applicant?.fullName ?? 'A member',
          groupName: group?.name ?? application.clubName,
          url: url(`/club-confirmation?token=${token}`),
        }),
      });
      await recordAudit(db, actor, {
        action: 'update',
        entityType: 'club-application',
        groupId: application.groupId,
        entityId: application.id,
        label: application.clubName,
        changes: { confirmationSentTo: request.body.email },
      });
      return { ok: true as const };
    },
  );

  /** A confirmation link works for 30 days after it was sent. */
  const CONFIRMATION_DAYS = 30;
  const byToken = async (token: string) => {
    const [application] = await db
      .select()
      .from(clubApplications)
      .where(eq(clubApplications.confirmationTokenHash, hashToken(token)));
    const sent = application?.confirmationSentAt?.getTime() ?? 0;
    if (!application || sent < Date.now() - CONFIRMATION_DAYS * 86_400_000)
      throw notFound('This link isn’t valid, or has expired.');
    return application;
  };

  app.get(
    '/club-confirmations',
    {
      config: { access: 'public', rateLimit: authRateLimit(config) },
      schema: {
        tags: ['groups'],
        summary: 'What a club confirmation link is about (FR-17.18)',
        querystring: z.object({ token: z.string().min(1) }),
        response: {
          200: z.object({
            clubName: z.string(),
            applicant: z.string().nullable(),
            answered: z.enum(['confirmed', 'denied']).nullable(),
            open: z.boolean(),
          }),
          404: errorResponseSchema,
        },
      },
    },
    async (request) => {
      const application = await byToken(request.query.token);
      const [applicant] = application.applicantId
        ? await db.select().from(users).where(eq(users.id, application.applicantId))
        : [];
      return {
        clubName: application.clubName,
        // The applicant's name only while there is something to answer.
        applicant: application.status === 'pending' ? (applicant?.fullName ?? null) : null,
        answered: application.confirmationAnswer,
        open: application.status === 'pending',
      };
    },
  );

  app.post(
    '/club-confirmations',
    {
      config: { access: 'public', rateLimit: authRateLimit(config) },
      schema: {
        tags: ['groups'],
        summary: 'The representative confirms or denies the club’s involvement (FR-17.18)',
        body: z.object({ token: z.string().min(1), answer: z.enum(['confirmed', 'denied']) }),
        response: { 200: ok, 404: errorResponseSchema, 409: errorResponseSchema },
      },
    },
    async (request) => {
      const application = await byToken(request.body.token);
      if (application.status !== 'pending') throw conflict('This application has been decided.');
      // Answered once; a second answer (or a race between two) is refused.
      const [answered] = await db
        .update(clubApplications)
        .set({ confirmationAnswer: request.body.answer, confirmationAnsweredAt: new Date() })
        .where(
          and(
            eq(clubApplications.id, application.id),
            eq(clubApplications.status, 'pending'),
            isNull(clubApplications.confirmationAnswer),
          ),
        )
        .returning({ id: clubApplications.id });
      if (!answered) throw conflict('This link has already been answered.');
      await recordAudit(
        db,
        { system: `Club representative (${application.confirmationEmail})` },
        {
          action: 'update',
          entityType: 'club-application',
          entityId: application.id,
          label: application.clubName,
          changes: { representativeAnswer: request.body.answer },
        },
      );
      return { ok: true as const };
    },
  );

  app.post(
    '/admin/club-applications/:id/decision',
    {
      config: { access: 'admin' },
      schema: {
        tags: ['groups'],
        summary:
          'Approve, recording how the club was verified, or decline with a reason (FR-17.17, FR-17.19)',
        params: idParams,
        body: clubDecisionSchema,
        response: { 200: ok, ...errors },
      },
    },
    async (request) => {
      const actor = requireActor(request);
      const application = await loadApplication(request.params.id);
      if (application.status !== 'pending') throw conflict('This application has been decided.');
      const body = request.body;
      const approved = body.decision === 'approve';
      if (approved)
        await checkClubIdentity(
          db,
          { name: application.clubName, callsign: application.clubCallsign },
          application.groupId,
        );
      const [group] = await db.select().from(groups).where(eq(groups.id, application.groupId));
      if (!group) throw notFound('The group no longer exists.');
      await db.transaction(async (tx) => {
        await tx
          .update(clubApplications)
          .set({
            status: approved ? 'approved' : 'declined',
            decidedBy: actor.userId,
            decidedAt: new Date(),
            ...(body.decision === 'approve'
              ? {
                  verificationMethod: body.verificationMethod,
                  verificationNotes: body.verificationNotes,
                }
              : { declineReason: body.reason }),
          })
          .where(eq(clubApplications.id, application.id));
        if (approved)
          await tx
            .update(groups)
            .set({
              kind: 'club',
              name: application.clubName,
              clubCallsign: application.clubCallsign,
              ...(application.kind === 'new'
                ? {
                    website: application.website ?? group.website,
                    countryCode: application.countryCode ?? group.countryCode,
                    regionName: application.regionName ?? group.regionName,
                    county: application.county ?? group.county,
                    verifiedAt: new Date(),
                    verifiedBy: actor.userId,
                  }
                : {}),
            })
            .where(eq(groups.id, group.id));
        await recordAudit(tx, actor, {
          action: 'update',
          entityType: 'club-application',
          groupId: application.groupId,
          entityId: application.id,
          label: application.clubName,
          changes: approved
            ? {
                decision: 'approved',
                verificationMethod: body.decision === 'approve' ? body.verificationMethod : null,
              }
            : { decision: 'declined', reason: body.decision === 'decline' ? body.reason : null },
        });
      });
      const [applicant] = application.applicantId
        ? await db.select().from(users).where(eq(users.id, application.applicantId))
        : [];
      if (applicant)
        await sendEmail({
          to: applicant.email,
          ...clubDecisionEmail({
            clubName: application.clubName,
            approved,
            kind: application.kind,
            ...(body.decision === 'decline' ? { reason: body.reason } : {}),
            url: url(`/groups/${group.id}`),
          }),
        });
      return { ok: true as const };
    },
  );

  app.post(
    '/groups/:id/club-status/removal',
    {
      config: { access: 'admin' },
      schema: {
        tags: ['groups'],
        summary:
          'Remove a group’s verified club status, with a reason emailed to its Group Managers (FR-17.19)',
        params: idParams,
        body: reasonSchema,
        response: { 200: ok, ...errors },
      },
    },
    async (request) => {
      const actor = requireActor(request);
      const [group] = await db.select().from(groups).where(eq(groups.id, request.params.id));
      if (!group) throw notFound('Group not found.');
      if (group.kind !== 'club')
        throw new AppError(409, 'NOT_A_CLUB', 'This group isn’t a verified club.');
      await db
        .update(groups)
        .set({ kind: 'team', verifiedAt: null, verifiedBy: null, clubCallsign: null })
        .where(eq(groups.id, group.id));
      await recordAudit(db, actor, {
        action: 'update',
        entityType: 'group',
        entityId: group.id,
        label: group.name,
        changes: { clubStatusRemoved: request.body.reason },
      });
      const managers = await db
        .select({ email: users.email })
        .from(groupMembers)
        .innerJoin(users, eq(users.id, groupMembers.userId))
        .where(and(eq(groupMembers.groupId, group.id), eq(groupMembers.role, 'manager')));
      for (const { email } of managers)
        await sendEmail({
          to: email,
          ...clubStatusRemovedEmail({
            groupName: group.name,
            reason: request.body.reason,
            url: url(`/groups/${group.id}`),
          }),
        });
      return { ok: true as const };
    },
  );
};
