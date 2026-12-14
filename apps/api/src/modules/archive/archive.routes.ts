import {
  ARCHIVE_PAGE_SIZE,
  archiveChangeSchema,
  archiveQuerySchema,
  RACE_STATUSES,
  RACE_STATUS_LABELS,
  type ArchivedRecord,
} from '@raceorg/shared';
import { and, asc, count, desc, eq, inArray, isNotNull, isNull, sql, type SQL } from 'drizzle-orm';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { requireActor } from '../../auth/auth.hooks.ts';
import { deleteUserSessions } from '../../auth/sessions.ts';
import { races, reports, users } from '../../db/schema/index.ts';
import { recordAudit, type AuditEntry } from '../../lib/audit.ts';
import type { RouteDeps } from '../../lib/deps.ts';
import { conflict, errorResponseSchema } from '../../lib/errors.ts';
import { prefixQuery } from '../../lib/search.ts';

const errors = { 400: errorResponseSchema, 403: errorResponseSchema, 409: errorResponseSchema };

const recordSchema = z.object({
  id: z.string(),
  type: z.enum(['races', 'users', 'reports']),
  title: z.string(),
  detail: z.string(),
  date: z.string().nullable(),
  archivedAt: z.string(),
});

const day = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);

/** Archiving and the archive view (FR-15). Administrators only. */
export const archiveRoutes: FastifyPluginAsyncZod<RouteDeps> = async (app, { db }) => {
  app.get(
    '/admin/archive',
    {
      config: { access: 'admin' },
      schema: {
        tags: ['archive'],
        summary: 'Archived races, accounts or reports, with search and filters (FR-15.4, TR-4.8)',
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
      const offset = (page - 1) * ARCHIVE_PAGE_SIZE;
      const words = prefixQuery(q);
      let records: ArchivedRecord[];
      let total: number;

      if (type === 'races') {
        const conditions: (SQL | undefined)[] = [isNotNull(races.archivedAt)];
        if (words)
          conditions.push(
            sql`to_tsvector('simple', ${races.name} || ' ' || coalesce(${races.venue}, '')) @@ ${words}`,
          );
        if (from) conditions.push(sql`${races.startDate} >= ${from}`);
        if (until) conditions.push(sql`${races.startDate} <= ${until}`);
        const where = and(...conditions);
        total = (await db.select({ total: count() }).from(races).where(where))[0]?.total ?? 0;
        const rows = await db
          .select()
          .from(races)
          .where(where)
          .orderBy(desc(races.startDate))
          .limit(ARCHIVE_PAGE_SIZE)
          .offset(offset);
        records = rows.map((r) => ({
          id: r.id,
          type,
          title: r.name,
          detail: [RACE_STATUS_LABELS[r.status], r.venue].filter(Boolean).join(' · '),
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
          detail: `${u.email} · ${u.kind === 'organizer' ? 'Race Organizer' : 'Operator'}`,
          date: day(u.lastLoginAt),
          archivedAt: u.archivedAt!.toISOString(),
        }));
      } else {
        const conditions: (SQL | undefined)[] = [isNotNull(reports.archivedAt)];
        if (q) conditions.push(sql`${reports.search} @@ websearch_to_tsquery('english', ${q})`);
        if (from) conditions.push(sql`${races.startDate} >= ${from}`);
        if (until) conditions.push(sql`${races.startDate} <= ${until}`);
        const where = and(...conditions);
        total =
          (
            await db
              .select({ total: count() })
              .from(reports)
              .innerJoin(races, eq(races.id, reports.raceId))
              .where(where)
          )[0]?.total ?? 0;
        const rows = await db
          .select({
            report: reports,
            raceName: races.name,
            startDate: races.startDate,
            author: users.fullName,
          })
          .from(reports)
          .innerJoin(races, eq(races.id, reports.raceId))
          .leftJoin(users, eq(users.id, reports.authorId))
          .where(where)
          .orderBy(desc(races.startDate))
          .limit(ARCHIVE_PAGE_SIZE)
          .offset(offset);
        records = rows.map((r) => ({
          id: r.report.id,
          type,
          title: `${r.raceName}: ${r.report.stationLabel ?? 'Race report'}`,
          detail: `By ${r.author ?? 'a former member'}`,
          date: r.startDate,
          archivedAt: r.report.archivedAt!.toISOString(),
        }));
      }
      return { records, total, page, pageSize: ARCHIVE_PAGE_SIZE };
    },
  );

  app.get(
    '/admin/archive/races-to-archive',
    {
      config: { access: 'admin' },
      schema: {
        tags: ['archive'],
        summary:
          'Races not yet archived, optionally only completed ones that ended before a date (FR-15.7)',
        querystring: z.object({ completedBefore: z.iso.date().optional() }),
        response: {
          200: z.object({
            races: z.array(
              z.object({
                id: z.string(),
                name: z.string(),
                startDate: z.string(),
                endDate: z.string(),
                status: z.enum(RACE_STATUSES),
              }),
            ),
          }),
        },
      },
    },
    async (request) => {
      const { completedBefore } = request.query;
      const rows = await db
        .select({
          id: races.id,
          name: races.name,
          startDate: races.startDate,
          endDate: races.endDate,
          status: races.status,
        })
        .from(races)
        .where(
          and(
            isNull(races.archivedAt),
            completedBefore
              ? and(eq(races.status, 'completed'), sql`${races.endDate} < ${completedBefore}`)
              : undefined,
          ),
        )
        .orderBy(asc(races.startDate));
      return { races: rows };
    },
  );

  app.post(
    '/admin/archive',
    {
      config: { access: 'admin' },
      schema: {
        tags: ['archive'],
        summary:
          'Archive or unarchive races, accounts or reports (FR-15.1, FR-15.3, FR-15.5, FR-15.7, FR-15.8)',
        body: archiveChangeSchema,
        response: { 200: z.object({ changed: z.number() }), ...errors },
      },
    },
    async (request) => {
      const actor = requireActor(request);
      const { type, ids, archived } = request.body;
      const action = archived ? 'archive' : 'unarchive';
      const stamp = archived ? new Date() : null;
      // Only records whose state actually changes are touched and logged.
      const changed = await db.transaction(async (tx) => {
        let entries: AuditEntry[];
        if (type === 'races') {
          // Stations, requests, assignments and reports go with the race (FR-15.3):
          // they are hidden and read-only through it, so unarchiving restores them as they were.
          const rows = await tx
            .update(races)
            .set({ archivedAt: stamp })
            .where(
              and(
                inArray(races.id, ids),
                archived ? isNull(races.archivedAt) : isNotNull(races.archivedAt),
              ),
            )
            .returning({ id: races.id, name: races.name });
          entries = rows.map((r) => ({
            action,
            entityType: 'race',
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
            .returning({ id: reports.id, label: reports.stationLabel, raceId: reports.raceId });
          const names = new Map(
            (rows.length
              ? await tx
                  .select({ id: races.id, name: races.name })
                  .from(races)
                  .where(
                    inArray(
                      races.id,
                      rows.map((r) => r.raceId),
                    ),
                  )
              : []
            ).map((r) => [r.id, r.name]),
          );
          entries = rows.map((r) => ({
            action,
            entityType: 'report',
            entityId: r.id,
            label: `${names.get(r.raceId) ?? 'Race'}: ${r.label ?? 'Race report'}`,
          }));
        }
        await recordAudit(tx, actor, entries);
        return entries.length;
      });
      return { changed };
    },
  );
};
