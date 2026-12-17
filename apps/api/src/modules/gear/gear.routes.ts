import { gearCategorySchema, gearItemSchema } from '@hamcomms/shared';
import { and, asc, eq, isNull, ne, sql } from 'drizzle-orm';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { requireActor } from '../../auth/auth.hooks.ts';
import type { Database } from '../../db/client.ts';
import { gearCategories, gearItems, type GearCategoryRow } from '../../db/schema/index.ts';
import type { RouteDeps } from '../../lib/deps.ts';
import { AppError, conflict, errorResponseSchema, notFound } from '../../lib/errors.ts';
import {
  gearCategoryResponseSchema,
  gearItemResponseSchema,
  knownIcon,
  listGear,
} from './gear.service.ts';

const idParams = z.object({ id: z.uuid() });

type GearInput = z.output<typeof gearItemSchema>;

const chooseCategory = () =>
  new AppError(400, 'VALIDATION_ERROR', 'Choose a category from the list.', {
    categoryId: 'Choose a category from the list.',
  });

/**
 * The category for a new or changed item. A retired category may stay on an
 * item that already has it, but can't be newly chosen.
 */
async function categoryFor(db: Database, categoryId: string, currentCategoryId?: string) {
  const [category] = await db
    .select()
    .from(gearCategories)
    .where(eq(gearCategories.id, categoryId));
  if (!category || (category.archivedAt && category.id !== currentCategoryId))
    throw chooseCategory();
  return category;
}

/** Bands, modes and power apply only to radios (FR-8.3); drop them for anything else. */
function forCategory(item: GearInput, category: GearCategoryRow): GearInput {
  return category.isRadio
    ? item
    : { ...item, bandCodes: [], otherBands: null, modes: [], powerWatts: null };
}

async function requireUniqueName(db: Database, name: string, exceptId?: string) {
  const [same] = await db
    .select({ id: gearCategories.id })
    .from(gearCategories)
    .where(
      and(
        eq(sql`lower(${gearCategories.name})`, name.toLowerCase()),
        exceptId ? ne(gearCategories.id, exceptId) : undefined,
      ),
    );
  if (same)
    throw new AppError(409, 'NAME_TAKEN', 'A category with that name already exists.', {
      name: 'A category with that name already exists.',
    });
}

/** Your gear inventory (FR-8.1–8.4) and gear categories (FR-8.2, FR-8.6). */
export const gearRoutes: FastifyPluginAsyncZod<RouteDeps> = async (app, { db }) => {
  app.get(
    '/gear',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['gear'],
        summary: 'Your gear',
        response: { 200: z.object({ items: z.array(gearItemResponseSchema) }) },
      },
    },
    async (request) => ({ items: await listGear(db, requireActor(request).userId) }),
  );

  app.post(
    '/gear',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['gear'],
        summary: 'Add an item to your gear',
        body: gearItemSchema,
        response: { 201: z.object({ id: z.string() }), 400: errorResponseSchema },
      },
    },
    async (request, reply) => {
      const actor = requireActor(request);
      const category = await categoryFor(db, request.body.categoryId);
      const [item] = await db
        .insert(gearItems)
        .values({ ...forCategory(request.body, category), userId: actor.userId })
        .returning({ id: gearItems.id });
      return reply.status(201).send({ id: item!.id });
    },
  );

  app.put(
    '/gear/:id',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['gear'],
        summary: 'Change one of your gear items',
        params: idParams,
        body: gearItemSchema,
        response: {
          200: z.object({ ok: z.literal(true) }),
          400: errorResponseSchema,
          404: errorResponseSchema,
        },
      },
    },
    async (request) => {
      const actor = requireActor(request);
      const ownItem = and(eq(gearItems.id, request.params.id), eq(gearItems.userId, actor.userId));
      const [existing] = await db.select().from(gearItems).where(ownItem);
      if (!existing) throw notFound('Gear item not found.');
      const category = await categoryFor(db, request.body.categoryId, existing.categoryId);
      await db.update(gearItems).set(forCategory(request.body, category)).where(ownItem);
      return { ok: true as const };
    },
  );

  app.delete(
    '/gear/:id',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['gear'],
        summary: 'Remove one of your gear items',
        params: idParams,
        response: { 200: z.object({ ok: z.literal(true) }), 404: errorResponseSchema },
      },
    },
    async (request) => {
      const actor = requireActor(request);
      const deleted = await db
        .delete(gearItems)
        .where(and(eq(gearItems.id, request.params.id), eq(gearItems.userId, actor.userId)))
        .returning({ id: gearItems.id });
      if (deleted.length === 0) throw notFound('Gear item not found.');
      return { ok: true as const };
    },
  );

  app.get(
    '/gear-categories',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['gear'],
        summary: 'Gear categories (retired ones only for Administrators, with ?all=true)',
        querystring: z.object({ all: z.stringbool().optional() }),
        response: { 200: z.object({ categories: z.array(gearCategoryResponseSchema) }) },
      },
    },
    async (request) => {
      const actor = requireActor(request);
      const includeRetired = request.query.all === true && actor.isAdmin;
      const rows = await db
        .select()
        .from(gearCategories)
        .where(includeRetired ? undefined : isNull(gearCategories.archivedAt))
        .orderBy(asc(gearCategories.sortOrder), asc(gearCategories.name));
      return {
        categories: rows.map((c) => ({
          id: c.id,
          name: c.name,
          icon: knownIcon(c.icon),
          isRadio: c.isRadio,
          sortOrder: c.sortOrder,
          archived: c.archivedAt !== null,
        })),
      };
    },
  );

  app.post(
    '/gear-categories',
    {
      config: { access: 'admin' },
      schema: {
        tags: ['gear'],
        summary: 'Add a gear category (FR-8.6)',
        body: gearCategorySchema,
        response: { 201: z.object({ id: z.string() }), 409: errorResponseSchema },
      },
    },
    async (request, reply) => {
      await requireUniqueName(db, request.body.name);
      const [{ max } = { max: 0 }] = await db
        .select({ max: sql<number>`coalesce(max(${gearCategories.sortOrder}), 0)::int` })
        .from(gearCategories);
      const [created] = await db
        .insert(gearCategories)
        .values({ ...request.body, sortOrder: max + 10 })
        .returning({ id: gearCategories.id });
      return reply.status(201).send({ id: created!.id });
    },
  );

  app.patch(
    '/gear-categories/:id',
    {
      config: { access: 'admin' },
      schema: {
        tags: ['gear'],
        summary:
          'Rename, change the icon or radio flag of, retire or restore a gear category (FR-8.6)',
        params: idParams,
        body: gearCategorySchema.partial().extend({ archived: z.boolean().optional() }),
        response: {
          200: z.object({ ok: z.literal(true) }),
          404: errorResponseSchema,
          409: errorResponseSchema,
        },
      },
    },
    async (request) => {
      const { name, icon, isRadio, archived } = request.body;
      const [category] = await db
        .select()
        .from(gearCategories)
        .where(eq(gearCategories.id, request.params.id));
      if (!category) throw notFound('Category not found.');
      if (name !== undefined) await requireUniqueName(db, name, category.id);
      await db
        .update(gearCategories)
        .set({
          ...(name !== undefined && { name }),
          ...(icon !== undefined && { icon }),
          ...(isRadio !== undefined && { isRadio }),
          ...(archived !== undefined && {
            archivedAt: archived ? (category.archivedAt ?? new Date()) : null,
          }),
        })
        .where(eq(gearCategories.id, category.id));
      return { ok: true as const };
    },
  );

  app.post(
    '/gear-categories/order',
    {
      config: { access: 'admin' },
      schema: {
        tags: ['gear'],
        summary: 'Set the display order of gear categories (FR-8.6)',
        body: z.object({ ids: z.array(z.uuid()).min(1) }),
        response: { 200: z.object({ ok: z.literal(true) }), 409: errorResponseSchema },
      },
    },
    async (request) => {
      const { ids } = request.body;
      const all = await db.select({ id: gearCategories.id }).from(gearCategories);
      if (
        ids.length !== all.length ||
        new Set(ids).size !== ids.length ||
        !all.every((c) => ids.includes(c.id))
      ) {
        throw conflict('The order must list every category exactly once. Reload and try again.');
      }
      await db.transaction(async (tx) => {
        for (const [index, id] of ids.entries()) {
          await tx
            .update(gearCategories)
            .set({ sortOrder: (index + 1) * 10 })
            .where(eq(gearCategories.id, id));
        }
      });
      return { ok: true as const };
    },
  );
};
