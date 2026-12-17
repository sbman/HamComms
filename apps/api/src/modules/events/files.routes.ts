import multipart from '@fastify/multipart';
import { and, asc, eq, isNull } from 'drizzle-orm';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { requireActor } from '../../auth/auth.hooks.ts';
import { files, users } from '../../db/schema/index.ts';
import type { RouteDeps } from '../../lib/deps.ts';
import { errorResponseSchema, notFound } from '../../lib/errors.ts';
import { readUpload, sendFile } from '../../lib/uploads.ts';
import { loadManagedEvent, loadEvent } from './events.service.ts';

const fileSchema = z.object({
  id: z.string(),
  name: z.string(),
  contentType: z.string(),
  sizeBytes: z.number(),
  uploadedAt: z.string(),
  uploadedBy: z.string().nullable(),
});
const errors = {
  400: errorResponseSchema,
  403: errorResponseSchema,
  404: errorResponseSchema,
  413: errorResponseSchema,
  415: errorResponseSchema,
};
const fileParams = z.object({ id: z.uuid(), fileId: z.uuid() });

/** Files attached to an event's documentation (FR-4.7, NFR-2.7, TR-7.1–7.4). */
export const eventFileRoutes: FastifyPluginAsyncZod<RouteDeps> = async (
  app,
  { db, storage, config },
) => {
  await app.register(multipart, {
    limits: { files: 1, fields: 0, fileSize: config.UPLOAD_MAX_MB * 1024 * 1024 },
  });

  app.get(
    '/:id/files',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['events'],
        summary: 'Files attached to the event documentation (FR-4.7)',
        params: z.object({ id: z.uuid() }),
        response: { 200: z.object({ files: z.array(fileSchema) }), ...errors },
      },
    },
    async (request) => {
      const event = await loadEvent(db, requireActor(request), request.params.id);
      const rows = await db
        .select({
          id: files.id,
          name: files.originalName,
          contentType: files.contentType,
          sizeBytes: files.sizeBytes,
          uploadedAt: files.createdAt,
          uploadedBy: users.fullName,
        })
        .from(files)
        .leftJoin(users, eq(users.id, files.uploadedBy))
        .where(and(eq(files.eventId, event.id), isNull(files.reportId)))
        .orderBy(asc(files.createdAt));
      return { files: rows.map((r) => ({ ...r, uploadedAt: r.uploadedAt.toISOString() })) };
    },
  );

  app.post(
    '/:id/files',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['events'],
        summary: 'Attach a file to the event documentation (FR-4.7, NFR-2.7)',
        consumes: ['multipart/form-data'],
        params: z.object({ id: z.uuid() }),
        response: { 201: fileSchema, ...errors },
      },
    },
    async (request, reply) => {
      const actor = requireActor(request);
      const event = await loadManagedEvent(db, actor, request.params.id);
      const { data, name, contentType, extension } = await readUpload(
        request,
        config.UPLOAD_MAX_MB,
      );
      const stored = await storage.put(data, { extension });
      try {
        const [row] = await db
          .insert(files)
          .values({
            eventId: event.id,
            uploadedBy: actor.userId,
            originalName: name,
            contentType,
            sizeBytes: stored.sizeBytes,
            storageKey: stored.key,
          })
          .returning();
        return await reply.status(201).send({
          id: row!.id,
          name,
          contentType,
          sizeBytes: stored.sizeBytes,
          uploadedAt: row!.createdAt.toISOString(),
          uploadedBy: actor.fullName,
        });
      } catch (err) {
        await storage.delete(stored.key);
        throw err;
      }
    },
  );

  app.get(
    '/:id/files/:fileId',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['events'],
        summary: 'Download a file (TR-7.4: only through the API, after a permission check)',
        params: fileParams,
      },
    },
    async (request, reply) => {
      const event = await loadEvent(db, requireActor(request), request.params.id);
      const [file] = await db
        .select()
        .from(files)
        .where(
          and(
            eq(files.id, request.params.fileId),
            eq(files.eventId, event.id),
            isNull(files.reportId),
          ),
        );
      if (!file) throw notFound('File not found.');
      return sendFile(reply, file, await storage.get(file.storageKey));
    },
  );

  app.delete(
    '/:id/files/:fileId',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['events'],
        summary: 'Remove a file (FR-4.7)',
        params: fileParams,
        response: { 200: z.object({ ok: z.literal(true) }), ...errors },
      },
    },
    async (request) => {
      const event = await loadManagedEvent(db, requireActor(request), request.params.id);
      const [removed] = await db
        .delete(files)
        .where(
          and(
            eq(files.id, request.params.fileId),
            eq(files.eventId, event.id),
            isNull(files.reportId),
          ),
        )
        .returning({ key: files.storageKey });
      if (!removed) throw notFound('File not found.');
      await storage.delete(removed.key);
      return { ok: true as const };
    },
  );
};
