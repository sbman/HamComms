import { and, asc, desc, eq, isNull } from 'drizzle-orm';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { requireActor } from '../../auth/auth.hooks.ts';
import { verifyPassword } from '../../auth/passwords.ts';
import { clearSessionCookies } from '../../auth/sessions.ts';
import {
  agreementAcceptances,
  agreements,
  assignments,
  eventRequests,
  events,
  groupMembers,
  groups,
  memberReports,
  reports,
  stations,
  users,
} from '../../db/schema/index.ts';
import { memberReportEmail } from '../../email/templates/privacy-emails.ts';
import { recordAudit } from '../../lib/audit.ts';
import type { RouteDeps } from '../../lib/deps.ts';
import { AppError, conflict, errorResponseSchema, notFound } from '../../lib/errors.ts';
import { listGear } from '../gear/gear.service.ts';
import { administratorEmails, loadGroup } from '../groups/groups.service.ts';
import { historyOf } from '../history/history.routes.ts';
import { loadEvent } from '../events/events.service.ts';
import { previousCallsigns } from '../profile/callsign-changes.ts';
import { toProfile } from '../profile/profile.service.ts';
import { closeAccount, closingBlocked } from './accounts.service.ts';

const ok = z.object({ ok: z.literal(true) });
const errors = {
  400: errorResponseSchema,
  403: errorResponseSchema,
  404: errorResponseSchema,
  409: errorResponseSchema,
};

const reportView = z.object({
  id: z.string(),
  subjectType: z.enum(['event', 'group', 'member']),
  subjectId: z.string().nullable(),
  subjectLabel: z.string(),
  explanation: z.string(),
  reporter: z.string(),
  createdAt: z.string(),
  resolvedAt: z.string().nullable(),
  resolvedBy: z.string().nullable(),
  resolution: z.string().nullable(),
});

/**
 * Members' own data (FR-21.3, FR-21.4) and reports to the Administrators
 * (FR-21.5).
 */
export const privacyRoutes: FastifyPluginAsyncZod<RouteDeps> = async (app, deps) => {
  const { db, config, sendEmail } = deps;

  app.get(
    '/profile/export',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['privacy'],
        summary: 'Download your own data as a JSON file (FR-21.3)',
        response: { 200: z.record(z.string(), z.unknown()) },
      },
    },
    async (request, reply) => {
      const actor = requireActor(request);
      const [user] = await db.select().from(users).where(eq(users.id, actor.userId));
      if (!user) throw notFound('Account not found.');
      const [memberships, requests, worked, written, accepted] = await Promise.all([
        db
          .select({ group: groups.name, role: groupMembers.role, status: groupMembers.status })
          .from(groupMembers)
          .innerJoin(groups, eq(groups.id, groupMembers.groupId))
          .where(eq(groupMembers.userId, user.id)),
        db
          .select({
            event: events.name,
            status: eventRequests.status,
            availability: eventRequests.availability,
            notes: eventRequests.notes,
            createdAt: eventRequests.createdAt,
          })
          .from(eventRequests)
          .innerJoin(events, eq(events.id, eventRequests.eventId))
          .where(eq(eventRequests.userId, user.id))
          .orderBy(asc(events.startDate)),
        db
          .select({
            event: events.name,
            station: stations.name,
            startsAt: assignments.startsAt,
            endsAt: assignments.endsAt,
            attendance: assignments.attendance,
          })
          .from(assignments)
          .innerJoin(events, eq(events.id, assignments.eventId))
          .innerJoin(stations, eq(stations.id, assignments.stationId))
          .where(eq(assignments.userId, user.id))
          .orderBy(asc(assignments.startsAt)),
        db
          .select({
            event: events.name,
            station: reports.stationLabel,
            wentWell: reports.wentWell,
            issues: reports.issues,
            recommendations: reports.recommendations,
            createdAt: reports.createdAt,
          })
          .from(reports)
          .innerJoin(events, eq(events.id, reports.eventId))
          .where(eq(reports.authorId, user.id)),
        db
          .select({
            kind: agreements.kind,
            version: agreements.version,
            acceptedAt: agreementAcceptances.acceptedAt,
          })
          .from(agreementAcceptances)
          .innerJoin(agreements, eq(agreements.id, agreementAcceptances.agreementId))
          .where(eq(agreementAcceptances.userId, user.id)),
      ]);
      const data = {
        exportedAt: new Date().toISOString(),
        profile: {
          ...toProfile(user, await previousCallsigns(db, user)),
          // Your own home location, which nobody else sees (FR-7.11).
          homeLocation: user.homeLabel
            ? {
                label: user.homeLabel,
                latitude: user.homeLatitude,
                longitude: user.homeLongitude,
                countryCode: user.homeCountryCode,
                regionName: user.homeRegionName,
                county: user.homeCounty,
              }
            : null,
          approvalMethod: user.approvalMethod,
          createdAt: user.createdAt.toISOString(),
          lastLoginAt: user.lastLoginAt?.toISOString() ?? null,
        },
        gear: await listGear(db, user.id),
        groups: memberships,
        requests,
        assignments: worked,
        history: await historyOf(db, user.id),
        reports: written,
        agreementsAccepted: accepted,
      };
      void reply.header(
        'content-disposition',
        `attachment; filename="hamcomms-data-${new Date().toISOString().slice(0, 10)}.json"`,
      );
      return data;
    },
  );

  app.get(
    '/profile/close',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['privacy'],
        summary: 'Whether you can close your account now, and if not why (FR-21.4)',
        response: { 200: z.object({ blocked: z.string().nullable() }) },
      },
    },
    async (request) => {
      const [user] = await db
        .select()
        .from(users)
        .where(eq(users.id, requireActor(request).userId));
      if (!user) throw notFound('Account not found.');
      return { blocked: await closingBlocked(db, user) };
    },
  );

  app.post(
    '/profile/close',
    {
      config: { access: 'authenticated', allowWithoutTerms: true },
      schema: {
        tags: ['privacy'],
        summary: 'Close your own account, confirmed with your password (FR-21.4)',
        body: z.object({ password: z.string().min(1) }),
        response: { 200: ok, ...errors },
      },
    },
    async (request, reply) => {
      const actor = requireActor(request);
      if (actor.preview) throw conflict('End the preview first.');
      const [user] = await db.select().from(users).where(eq(users.id, actor.userId));
      if (!user) throw notFound('Account not found.');
      if (!(await verifyPassword(user.passwordHash, request.body.password)))
        throw new AppError(400, 'WRONG_PASSWORD', 'That password isn’t right.', {
          password: 'That password isn’t right.',
        });
      await closeAccount({ db, sendEmail }, user, actor);
      clearSessionCookies(reply);
      return { ok: true as const };
    },
  );

  app.post(
    '/member-reports',
    {
      config: { access: 'authenticated', rateLimit: { max: 10, timeWindow: '1 hour' } },
      schema: {
        tags: ['privacy'],
        summary: 'Report an event, group or member to the Administrators (FR-21.5)',
        body: z.object({
          subjectType: z.enum(['event', 'group', 'member']),
          /** The event or group; for a member, their callsign. */
          subject: z.string().trim().min(1).max(100),
          explanation: z
            .string()
            .trim()
            .min(10, { error: 'Explain what happened in a few words.' })
            .max(2000, { error: 'Use at most 2,000 characters.' }),
        }),
        response: { 201: ok, ...errors },
      },
    },
    async (request, reply) => {
      const actor = requireActor(request);
      const { subjectType, subject, explanation } = request.body;
      let subjectId: string;
      let subjectLabel: string;
      if (subjectType === 'event') {
        const parsed = z.uuid().safeParse(subject);
        if (!parsed.success) throw notFound('Event not found.');
        const event = await loadEvent(db, actor, parsed.data);
        subjectId = event.id;
        subjectLabel = event.name;
      } else if (subjectType === 'group') {
        const parsed = z.uuid().safeParse(subject);
        if (!parsed.success) throw notFound('Group not found.');
        const group = await loadGroup(db, actor, parsed.data);
        subjectId = group.id;
        subjectLabel = group.name;
      } else {
        const [member] = await db
          .select({ id: users.id, fullName: users.fullName, callsign: users.callsign })
          .from(users)
          .where(and(eq(users.callsign, subject.toUpperCase()), isNull(users.closedAt)));
        if (!member)
          throw new AppError(404, 'NOT_FOUND', 'No member has that callsign.', {
            subject: 'No member has that callsign.',
          });
        subjectId = member.id;
        subjectLabel = `${member.fullName} (${member.callsign})`;
      }
      const [row] = await db
        .insert(memberReports)
        .values({ reporterId: actor.userId, subjectType, subjectId, subjectLabel, explanation })
        .returning({ id: memberReports.id });
      await recordAudit(db, actor, {
        action: 'report',
        entityType: 'member-report',
        entityId: row!.id,
        label: `${subjectType}: ${subjectLabel}`,
      });
      const reporter = actor.callsign ? `${actor.fullName} (${actor.callsign})` : actor.fullName;
      for (const to of await administratorEmails(db))
        await sendEmail({
          to,
          ...memberReportEmail({
            subject: subjectLabel,
            reporter,
            url: new URL('/admin/member-reports', config.APP_URL).toString(),
          }),
        });
      return reply.status(201).send({ ok: true as const });
    },
  );

  app.get(
    '/admin/member-reports',
    {
      config: { access: 'admin' },
      schema: {
        tags: ['privacy'],
        summary: 'Reports from members, open ones first (FR-21.5)',
        querystring: z.object({ all: z.stringbool().default(false) }),
        response: { 200: z.object({ reports: z.array(reportView) }) },
      },
    },
    async (request) => {
      const rows = await db
        .select()
        .from(memberReports)
        .where(request.query.all ? undefined : isNull(memberReports.resolvedAt))
        .orderBy(desc(memberReports.createdAt))
        .limit(200);
      const names = new Map<string, string>();
      const ids = [...new Set(rows.flatMap((r) => [r.reporterId, r.resolvedBy]).filter(Boolean))];
      for (const id of ids) {
        const [u] = await db
          .select({ fullName: users.fullName, callsign: users.callsign })
          .from(users)
          .where(eq(users.id, id!));
        if (u) names.set(id!, u.callsign ? `${u.fullName} (${u.callsign})` : u.fullName);
      }
      return {
        reports: rows.map((r) => ({
          id: r.id,
          subjectType: r.subjectType,
          subjectId: r.subjectId,
          subjectLabel: r.subjectLabel,
          explanation: r.explanation,
          reporter: (r.reporterId && names.get(r.reporterId)) || 'Former member',
          createdAt: r.createdAt.toISOString(),
          resolvedAt: r.resolvedAt?.toISOString() ?? null,
          resolvedBy: (r.resolvedBy && names.get(r.resolvedBy)) || null,
          resolution: r.resolution,
        })),
      };
    },
  );

  app.post(
    '/admin/member-reports/:id/resolve',
    {
      config: { access: 'admin' },
      schema: {
        tags: ['privacy'],
        summary: 'Mark a report dealt with, noting what was done (FR-21.5)',
        params: z.object({ id: z.uuid() }),
        body: z.object({ resolution: z.string().trim().min(1).max(2000) }),
        response: { 200: ok, ...errors },
      },
    },
    async (request) => {
      const actor = requireActor(request);
      const [row] = await db
        .update(memberReports)
        .set({
          resolvedAt: new Date(),
          resolvedBy: actor.userId,
          resolution: request.body.resolution,
        })
        .where(and(eq(memberReports.id, request.params.id), isNull(memberReports.resolvedAt)))
        .returning();
      if (!row) throw notFound('Report not found, or already dealt with.');
      await recordAudit(db, actor, {
        action: 'update',
        entityType: 'member-report',
        entityId: row.id,
        label: `${row.subjectType}: ${row.subjectLabel}`,
        changes: { resolved: true },
      });
      return { ok: true as const };
    },
  );
};
