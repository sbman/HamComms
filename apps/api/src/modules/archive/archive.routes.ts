import {
  ARCHIVE_PAGE_SIZE,
  archiveChangeSchema,
  archiveQuerySchema,
  EVENT_STATUSES,
  EVENT_STATUS_LABELS,
  type ArchivedRecord,
} from '@hamcomms/shared';
import { and, asc, count, desc, eq, inArray, isNotNull, isNull, sql, type SQL } from 'drizzle-orm';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { requireActor } from '../../auth/auth.hooks.ts';
import type { Actor } from '../../auth/permissions.ts';
import { deleteUserSessions } from '../../auth/sessions.ts';
import { events, reports, users } from '../../db/schema/index.ts';
import { recordAudit, type AuditEntry } from '../../lib/audit.ts';
import type { RouteDeps } from '../../lib/deps.ts';
import { conflict, errorResponseSchema, forbidden } from '../../lib/errors.ts';
import { prefixQuery } from '../../lib/search.ts';

const errors = { 400: errorResponseSchema, 403: errorResponseSchema, 409: errorResponseSchema };

const recordSchema = z.object({
  id: z.string(),
  type: z.enum(['events', 'users', 'reports']),
  title: z.string(),
  detail: z.string(),
  date: z.string().nullable(),
  archivedAt: z.string(),
});

const day = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);

/**
 * The events an actor may archive and see in the archive: every one for
 * Administrators (null), their own for Event Administrators (FR-15.1,
 * FR-15.4). Accounts are for Administrators only.
 */
function archiveScope(actor: Actor, type: 'events' | 'users' | 'reports'): string[] | null {
  if (actor.isAdmin) return null;
  if (!actor.isEventAdmin || type === 'users') throw forbidden('Only Administrators can do that.');
  return [...actor.ownedEventIds];
}

/** Archiving and the archive view (FR-15): Administrators, and Event Administrators for their own events. */
export const archiveRoutes: FastifyPluginAsyncZod<RouteDeps> = async (app, { db }) => {
  app.get(
    '/admin/archive',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['archive'],
        summary: 'Archived events, accounts or reports, with search and filters (FR-15.4, TR-4.8)',
        querystring: archiveQuerySchema,
        response: {
          200: z.object({
            records: z.array(recordSchema),
            total: z.number(),
            page: z.number(),
            pageSize: z.number(),
          }),
          ...errors,
        },
      },
    },
    async (request) => {
      const { type, q, from, until, page } = request.query;
      const own = archiveScope(requireActor(request), type);
      if (own && own.length === 0)
        return { records: [], total: 0, page, pageSize: ARCHIVE_PAGE_SIZE };
      const offset = (page - 1) * ARCHIVE_PAGE_SIZE;
      const words = prefixQuery(q);
      let records: ArchivedRecord[];
      let total: number;

      if (type === 'events') {
        const conditions: (SQL | undefined)[] = [
          isNotNull(events.archivedAt),
          own ? inArray(events.id, own) : undefined,
        ];
        if (words)
          conditions.push(
            sql`to_tsvector('simple', ${events.name} || ' ' || coalesce(${events.venue}, '')) @@ ${words}`,
          );
        if (from) conditions.push(sql`${events.startDate} >= ${from}`);
        if (until) conditions.push(sql`${events.startDate} <= ${until}`);
        const where = and(...conditions);
        total = (await db.select({ total: count() }).from(events).where(where))[0]?.total ?? 0;
        const rows = await db
          .select()
          .from(events)
          .where(where)
          .orderBy(desc(events.startDate))
          .limit(ARCHIVE_PAGE_SIZE)
          .offset(offset);
        records = rows.map((r) => ({
          id: r.id,
          type,
          title: r.name,
          detail: [EVENT_STATUS_LABELS[r.status], r.venue].filter(Boolean).join(' · '),
          date: r.startDate,
          archivedAt: r.archivedAt!.toISOString(),
        }));
      } else if (type === 'users') {
        const conditions: (SQL | undefined)[] = [isNotNull(users.archivedAt)];
        if (words)
          conditions.push(
            sql`to_tsvector('simple', ${users.fullName} || ' ' || coalesce(${users.callsign}, '') || ' ' || ${users.email}) @@ ${words}`,
          );
        if (from) conditions.push(sql`${users.archivedAt}::date >= ${from}`);
        if (until) conditions.push(sql`${users.archivedAt}::date <= ${until}`);
        const where = and(...conditions);
        total = (await db.select({ total: count() }).from(users).where(where))[0]?.total ?? 0;
        const rows = await db
          .select()
          .from(users)
          .where(where)
          .orderBy(asc(users.fullName))
          .limit(ARCHIVE_PAGE_SIZE)
          .offset(offset);
        records = rows.map((u) => ({
          id: u.id,
          type,
          title: u.callsign ? `${u.fullName} (${u.callsign})` : u.fullName,
          detail: `${u.email} · ${u.kind === 'organizer' ? 'Event Organizer' : 'Operator'}`,
          date: day(u.lastLoginAt),
          archivedAt: u.archivedAt!.toISOString(),
        }));
      } else {
        const conditions: (SQL | undefined)[] = [
          isNotNull(reports.archivedAt),
          own ? inArray(reports.eventId, own) : undefined,
        ];
        if (q) conditions.push(sql`${reports.search} @@ websearch_to_tsquery('english', ${q})`);
        if (from) conditions.push(sql`${events.startDate} >= ${from}`);
        if (until) conditions.push(sql`${events.startDate} <= ${until}`);
        const where = and(...conditions);
        total =
          (
            await db
              .select({ total: count() })
              .from(reports)
              .innerJoin(events, eq(events.id, reports.eventId))
              .where(where)
          )[0]?.total ?? 0;
        const rows = await db
          .select({
            report: reports,
            eventName: events.name,
            startDate: events.startDate,
            author: users.fullName,
          })
          .from(reports)
          .innerJoin(events, eq(events.id, reports.eventId))
          .leftJoin(users, eq(users.id, reports.authorId))
          .where(where)
          .orderBy(desc(events.startDate))
          .limit(ARCHIVE_PAGE_SIZE)
          .offset(offset);
        records = rows.map((r) => ({
          id: r.report.id,
          type,
          title: `${r.eventName}: ${r.report.stationLabel ?? 'Event report'}`,
          detail: `By ${r.author ?? 'a former member'}`,
          date: r.startDate,
          archivedAt: r.report.archivedAt!.toISOString(),
        }));
      }
      return { records, total, page, pageSize: ARCHIVE_PAGE_SIZE };
    },
  );

  app.get(
    '/admin/archive/events-to-archive',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['archive'],
        summary:
          'Events not yet archived, optionally only completed ones that ended before a date (FR-15.7)',
        querystring: z.object({ completedBefore: z.iso.date().optional() }),
        response: {
          200: z.object({
            events: z.array(
              z.object({
                id: z.string(),
                name: z.string(),
                startDate: z.string(),
                endDate: z.string(),
                status: z.enum(EVENT_STATUSES),
              }),
            ),
          }),
        },
      },
    },
    async (request) => {
      const { completedBefore } = request.query;
      const own = archiveScope(requireActor(request), 'events');
      if (own && own.length === 0) return { events: [] };
      const rows = await db
        .select({
          id: events.id,
          name: events.name,
          startDate: events.startDate,
          endDate: events.endDate,
          status: events.status,
        })
        .from(events)
        .where(
          and(
            isNull(events.archivedAt),
            own ? inArray(events.id, own) : undefined,
            completedBefore
              ? and(eq(events.status, 'completed'), sql`${events.endDate} < ${completedBefore}`)
              : undefined,
          ),
        )
        .orderBy(asc(events.startDate));
      return { events: rows };
    },
  );

  app.post(
    '/admin/archive',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['archive'],
        summary:
          'Archive or unarchive events, accounts or reports (FR-15.1, FR-15.3, FR-15.5, FR-15.7, FR-15.8)',
        body: archiveChangeSchema,
        response: { 200: z.object({ changed: z.number() }), ...errors },
      },
    },
    async (request) => {
      const actor = requireActor(request);
      const { type, ids: chosen, archived } = request.body;
      const own = archiveScope(actor, type);
      let ids = chosen;
      if (own && type === 'events') {
        if (ids.some((id) => !own.includes(id)))
          throw forbidden('You can archive only the events you administer.');
      } else if (own && type === 'reports') {
        if (own.length === 0)
          throw forbidden('You can archive only the reports of events you administer.');
        const allowed = await db
          .select({ id: reports.id })
          .from(reports)
          .where(and(inArray(reports.id, ids), inArray(reports.eventId, own)));
        if (allowed.length !== ids.length)
          throw forbidden('You can archive only the reports of events you administer.');
        ids = allowed.map((r) => r.id);
      }
      const action = archived ? 'archive' : 'unarchive';
      const stamp = archived ? new Date() : null;
      // Only records whose state actually changes are touched and logged.
      const changed = await db.transaction(async (tx) => {
        let entries: AuditEntry[];
        if (type === 'events') {
          // Stations, requests, assignments and reports go with the event (FR-15.3):
          // they are hidden and read-only through it, so unarchiving restores them as they were.
          const rows = await tx
            .update(events)
            .set({ archivedAt: stamp })
            .where(
              and(
                inArray(events.id, ids),
                archived ? isNull(events.archivedAt) : isNotNull(events.archivedAt),
              ),
            )
            .returning({ id: events.id, name: events.name });
          entries = rows.map((r) => ({
            action,
            entityType: 'event',
            entityId: r.id,
            label: r.name,
          }));
        } else if (type === 'users') {
          if (archived) {
            // FR-1.4: never archive the last active Administrator.
            const [{ others } = { others: 0 }] = await tx
              .select({ others: count() })
              .from(users)
              .where(
                and(
                  eq(users.isAdmin, true),
                  isNull(users.deactivatedAt),
                  isNull(users.archivedAt),
                  sql`${users.id} NOT IN (${sql.join(
                    ids.map((id) => sql`${id}`),
                    sql`, `,
                  )})`,
                ),
              );
            if (others === 0)
              throw conflict('There must always be at least one active Administrator.');
            if (ids.includes(actor.userId)) throw conflict('You can’t archive your own account.');
          }
          const rows = await tx
            .update(users)
            .set({ archivedAt: stamp })
            .where(
              and(
                inArray(users.id, ids),
                archived ? isNull(users.archivedAt) : isNotNull(users.archivedAt),
              ),
            )
            .returning({ id: users.id, fullName: users.fullName });
          // FR-15.5: archived accounts can't sign in; end their sessions now.
          if (archived) for (const r of rows) await deleteUserSessions(tx, r.id);
          entries = rows.map((r) => ({
            action,
            entityType: 'user',
            entityId: r.id,
            label: r.fullName,
          }));
        } else {
          const rows = await tx
            .update(reports)
            .set({ archivedAt: stamp })
            .where(
              and(
                inArray(reports.id, ids),
                archived ? isNull(reports.archivedAt) : isNotNull(reports.archivedAt),
              ),
            )
            .returning({ id: reports.id, label: reports.stationLabel, eventId: reports.eventId });
          const names = new Map(
            (rows.length
              ? await tx
                  .select({ id: events.id, name: events.name })
                  .from(events)
                  .where(
                    inArray(
                      events.id,
                      rows.map((r) => r.eventId),
                    ),
                  )
              : []
            ).map((r) => [r.id, r.name]),
          );
          entries = rows.map((r) => ({
            action,
            entityType: 'report',
            entityId: r.id,
            eventId: r.eventId,
            label: `${names.get(r.eventId) ?? 'Event'}: ${r.label ?? 'Event report'}`,
          }));
        }
        await recordAudit(tx, actor, entries);
        return entries.length;
      });
      return { changed };
    },
  );
};
