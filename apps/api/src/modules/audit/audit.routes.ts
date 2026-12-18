import {
  AUDIT_ACTION_LABELS,
  AUDIT_ENTITY_LABELS,
  AUDIT_PAGE_SIZE,
  auditQuerySchema,
  type AuditActionType,
  type AuditEntityType,
} from '@hamcomms/shared';
import { and, count, desc, eq, inArray, or, sql, type SQL } from 'drizzle-orm';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { requireActor } from '../../auth/auth.hooks.ts';
import { auditLog } from '../../db/schema/index.ts';
import { errorResponseSchema, forbidden } from '../../lib/errors.ts';
import type { RouteDeps } from '../../lib/deps.ts';

/**
 * The audit log, newest first (FR-16.3): all of it for Administrators; the
 * entries for their own events and groups for Event Administrators (FR-16.4).
 */
export const auditRoutes: FastifyPluginAsyncZod<RouteDeps> = async (app, { db }) => {
  app.get(
    '/admin/audit',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['audit'],
        summary: 'Who did what and when, with filters (FR-16.3, FR-16.4, TR-4.10)',
        querystring: auditQuerySchema,
        response: {
          200: z.object({
            entries: z.array(
              z.object({
                id: z.string(),
                at: z.string(),
                actor: z.string(),
                action: z.enum(
                  Object.keys(AUDIT_ACTION_LABELS) as [AuditActionType, ...AuditActionType[]],
                ),
                entityType: z.enum(
                  Object.keys(AUDIT_ENTITY_LABELS) as [AuditEntityType, ...AuditEntityType[]],
                ),
                entityId: z.string().nullable(),
                label: z.string(),
                changes: z.record(z.string(), z.unknown()),
              }),
            ),
            total: z.number(),
            page: z.number(),
            pageSize: z.number(),
          }),
          403: errorResponseSchema,
        },
      },
    },
    async (request) => {
      const actor = requireActor(request);
      const { entityType, action, entityId, eventId, from, until, page } = request.query;
      let scope: SQL | undefined;
      if (!actor.isAdmin) {
        if (!actor.isEventAdmin)
          throw forbidden('Only Administrators and Event Administrators can read the audit log.');
        const events = [...actor.ownedEventIds];
        const groups = actor.managedGroupIds ?? [];
        scope = or(
          events.length ? inArray(auditLog.eventId, events) : undefined,
          groups.length ? inArray(auditLog.groupId, [...groups]) : undefined,
          sql`false`,
        );
      }
      const conditions: (SQL | undefined)[] = [
        scope,
        eventId ? eq(auditLog.eventId, eventId) : undefined,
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
