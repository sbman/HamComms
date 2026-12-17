import { eventTypeSchema, type EventTypeOption } from '@hamcomms/shared';
import { and, asc, eq, isNull, ne, sql } from 'drizzle-orm';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { requireActor } from '../../auth/auth.hooks.ts';
import type { Database } from '../../db/client.ts';
import { eventTypes } from '../../db/schema/index.ts';
import { diff, recordAudit } from '../../lib/audit.ts';
import type { RouteDeps } from '../../lib/deps.ts';
import { AppError, conflict, errorResponseSchema, notFound } from '../../lib/errors.ts';

const idParams = z.object({ id: z.uuid() });
const typeSchema = z.object({
  id: z.string(),
  name: z.string(),
  sortOrder: z.number(),
  archived: z.boolean(),
});

async function requireUniqueName(db: Database, name: string, exceptId?: string) {
  const [taken] = await db
    .select({ id: eventTypes.id })
    .from(eventTypes)
    .where(
      and(
        sql`lower(${eventTypes.name}) = lower(${name})`,
        exceptId ? ne(eventTypes.id, exceptId) : undefined,
      ),
    );
  if (taken) {
    const message = 'There is already an event type with that name.';
    throw new AppError(409, 'NAME_TAKEN', message, { name: message });
  }
}

/** Kinds of event (FR-4.13): everyone reads them; Administrators manage them. */
export const eventTypeRoutes: FastifyPluginAsyncZod<RouteDeps> = async (app, { db }) => {
  app.get(
    '/event-types',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['events'],
        summary: 'Event types (retired ones too for Administrators, with ?all=true) (FR-4.13)',
        querystring: z.object({ all: z.stringbool().optional() }),
        response: { 200: z.object({ types: z.array(typeSchema) }) },
      },
    },
    async (request): Promise<{ types: EventTypeOption[] }> => {
      const actor = requireActor(request);
      const all = request.query.all === true && actor.isAdmin;
      const rows = await db
        .select()
        .from(eventTypes)
        .where(all ? undefined : isNull(eventTypes.archivedAt))
        .orderBy(asc(eventTypes.sortOrder), asc(eventTypes.name));
      return {
        types: rows.map((t) => ({
          id: t.id,
          name: t.name,
          sortOrder: t.sortOrder,
          archived: t.archivedAt !== null,
        })),
      };
    },
  );

  app.post(
    '/event-types',
    {
      config: { access: 'admin' },
      schema: {
        tags: ['events'],
        summary: 'Add an event type (FR-4.13)',
        body: eventTypeSchema,
        response: { 201: z.object({ id: z.string() }), 409: errorResponseSchema },
      },
    },
    async (request, reply) => {
      await requireUniqueName(db, request.body.name);
      const [{ max } = { max: 0 }] = await db
        .select({ max: sql<number>`coalesce(max(${eventTypes.sortOrder}), 0)::int` })
        .from(eventTypes);
      const [created] = await db
        .insert(eventTypes)
        .values({ name: request.body.name, sortOrder: max + 10 })
        .returning();
      await recordAudit(db, requireActor(request), {
        action: 'create',
        entityType: 'settings',
        entityId: created!.id,
        label: `Event type ${created!.name}`,
      });
      return reply.status(201).send({ id: created!.id });
    },
  );

  app.patch(
    '/event-types/:id',
    {
      config: { access: 'admin' },
      schema: {
        tags: ['events'],
        summary: 'Rename, retire or restore an event type (FR-4.13)',
        params: idParams,
        body: eventTypeSchema.partial().extend({ archived: z.boolean().optional() }),
        response: {
          200: z.object({ ok: z.literal(true) }),
          404: errorResponseSchema,
          409: errorResponseSchema,
        },
      },
    },
    async (request) => {
      const { name, archived } = request.body;
      const [type] = await db.select().from(eventTypes).where(eq(eventTypes.id, request.params.id));
      if (!type) throw notFound('Event type not found.');
      if (name !== undefined) await requireUniqueName(db, name, type.id);
      const [after] = await db
        .update(eventTypes)
        .set({
          ...(name !== undefined && { name }),
          ...(archived !== undefined && {
            archivedAt: archived ? (type.archivedAt ?? new Date()) : null,
          }),
        })
        .where(eq(eventTypes.id, type.id))
        .returning();
      const changes = diff(type, after!, ['name', 'archivedAt']);
      if (Object.keys(changes).length > 0)
        await recordAudit(db, requireActor(request), {
          action: 'update',
          entityType: 'settings',
          entityId: type.id,
          label: `Event type ${after!.name}`,
          changes,
        });
      return { ok: true as const };
    },
  );

  app.post(
    '/event-types/order',
    {
      config: { access: 'admin' },
      schema: {
        tags: ['events'],
        summary: 'Set the order event types are listed in (FR-4.13)',
        body: z.object({ ids: z.array(z.uuid()).min(1) }),
        response: { 200: z.object({ ok: z.literal(true) }), 409: errorResponseSchema },
      },
    },
    async (request) => {
      const { ids } = request.body;
      const all = await db.select({ id: eventTypes.id }).from(eventTypes);
      if (
        ids.length !== all.length ||
        new Set(ids).size !== ids.length ||
        !all.every((t) => ids.includes(t.id))
      )
        throw conflict('The order must list every event type exactly once. Reload and try again.');
      await db.transaction(async (tx) => {
        for (const [index, id] of ids.entries())
          await tx
            .update(eventTypes)
            .set({ sortOrder: (index + 1) * 10 })
            .where(eq(eventTypes.id, id));
      });
      return { ok: true as const };
    },
  );
};
