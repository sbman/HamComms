import { AUDIT_PAGE_SIZE, auditQuerySchema, type AuditEntityType } from '@hamcomms/shared';
import { and, count, desc, eq, sql, type SQL } from 'drizzle-orm';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { auditLog } from '../../db/schema/index.ts';
import type { RouteDeps } from '../../lib/deps.ts';

/** The audit log, newest first (FR-16.3). Administrators only. */
export const auditRoutes: FastifyPluginAsyncZod<RouteDeps> = async (app, { db }) => {
  app.get(
    '/admin/audit',
    {
      config: { access: 'admin' },
      schema: {
        tags: ['audit'],
        summary: 'Who did what and when, with filters (FR-16.3, TR-4.10)',
        querystring: auditQuerySchema,
        response: {
          200: z.object({
            entries: z.array(
              z.object({
                id: z.string(),
                at: z.string(),
                actor: z.string(),
                action: z.enum(['create', 'update', 'delete', 'archive', 'unarchive']),
                entityType: z.enum([
                  'event',
                  'station',
                  'assignment',
                  'invitation',
                  'user',
                  'report',
                  'settings',
                  'history',
                ]),
                entityId: z.string().nullable(),
                label: z.string(),
                changes: z.record(z.string(), z.unknown()),
              }),
            ),
            total: z.number(),
            page: z.number(),
            pageSize: z.number(),
          }),
        },
      },
    },
    async (request) => {
      const { entityType, action, entityId, from, until, page } = request.query;
      const conditions: (SQL | undefined)[] = [
        entityType ? eq(auditLog.entityType, entityType) : undefined,
        action ? eq(auditLog.action, action) : undefined,
        entityId ? eq(auditLog.entityId, entityId) : undefined,
        from ? sql`${auditLog.createdAt} >= ${from}::date` : undefined,
        until ? sql`${auditLog.createdAt} < (${until}::date + 1)` : undefined,
      ];
      const where = and(...conditions);
      const [{ total } = { total: 0 }] = await db
        .select({ total: count() })
        .from(auditLog)
        .where(where);
      const rows = await db
        .select()
        .from(auditLog)
        .where(where)
        .orderBy(desc(auditLog.createdAt))
        .limit(AUDIT_PAGE_SIZE)
        .offset((page - 1) * AUDIT_PAGE_SIZE);
      return {
        entries: rows.map((r) => ({
          id: r.id,
          at: r.createdAt.toISOString(),
          actor: r.actorLabel,
          action: r.action,
          entityType: r.entityType as AuditEntityType,
          entityId: r.entityId,
          label: r.label,
          changes: r.changes,
        })),
        total,
        page,
        pageSize: AUDIT_PAGE_SIZE,
      };
    },
  );
};
