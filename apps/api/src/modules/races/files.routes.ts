import multipart from '@fastify/multipart';
import { and, asc, eq } from 'drizzle-orm';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { fileTypeFromBuffer } from 'file-type';
import path from 'node:path';
import { z } from 'zod';
import { requireActor } from '../../auth/auth.hooks.ts';
import { files, users } from '../../db/schema/index.ts';
import type { RouteDeps } from '../../lib/deps.ts';
import { AppError, errorResponseSchema, notFound } from '../../lib/errors.ts';
import { loadManagedRace, loadRace } from './races.service.ts';

/**
 * File types a race's documentation may carry (TR-7.3), identified from the
 * file's content. Plain text has no signature, so it is accepted by extension
 * when the content really is text.
 */
const ALLOWED_TYPES: Record<string, string> = {
  'application/pdf': 'pdf',
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'pptx',
  'application/vnd.oasis.opendocument.text': 'odt',
  'application/vnd.oasis.opendocument.spreadsheet': 'ods',
  'application/vnd.oasis.opendocument.presentation': 'odp',
};
const TEXT_TYPES: Record<string, string> = { txt: 'text/plain', csv: 'text/csv', md: 'text/plain' };

const notAllowed = () =>
  new AppError(
    415,
    'FILE_TYPE_NOT_ALLOWED',
    'That type of file can’t be uploaded. Use PDF, an image, plain text, or a Word, Excel, PowerPoint or OpenDocument file.',
  );

function isText(data: Buffer): boolean {
  if (data.includes(0)) return false;
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(data);
    return true;
  } catch {
    return false;
  }
}

/** What a file is, from its content (TR-7.3); throws if it isn't allowed. */
async function identify(data: Buffer, fileName: string) {
  const detected = await fileTypeFromBuffer(data);
  if (detected) {
    const extension = ALLOWED_TYPES[detected.mime];
    if (!extension) throw notAllowed();
    return { contentType: detected.mime, extension };
  }
  const extension = path.extname(fileName).slice(1).toLowerCase();
  const contentType = TEXT_TYPES[extension];
  if (!contentType || !isText(data)) throw notAllowed();
  return { contentType, extension };
}

/** Keeps a display name only: no folders, control characters or overlong names. */
function cleanName(name: string): string {
  const base = path
    .basename(name.replaceAll('\\', '/'))
    .replace(/[\p{Cc}"]/gu, '')
    .trim();
  return (base || 'file').slice(-200);
}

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

/** Files attached to a race's documentation (FR-4.7, NFR-2.7, TR-7.1–7.4). */
export const raceFileRoutes: FastifyPluginAsyncZod<RouteDeps> = async (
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
        tags: ['races'],
        summary: 'Files attached to the race documentation (FR-4.7)',
        params: z.object({ id: z.uuid() }),
        response: { 200: z.object({ files: z.array(fileSchema) }), ...errors },
      },
    },
    async (request) => {
      const race = await loadRace(db, requireActor(request), request.params.id);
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
        .where(eq(files.raceId, race.id))
        .orderBy(asc(files.createdAt));
      return { files: rows.map((r) => ({ ...r, uploadedAt: r.uploadedAt.toISOString() })) };
    },
  );

  app.post(
    '/:id/files',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['races'],
        summary: 'Attach a file to the race documentation (FR-4.7, NFR-2.7)',
        consumes: ['multipart/form-data'],
        params: z.object({ id: z.uuid() }),
        response: { 201: fileSchema, ...errors },
      },
    },
    async (request, reply) => {
      const actor = requireActor(request);
      const race = await loadManagedRace(db, actor, request.params.id);
      const upload = await request.file().catch(() => undefined);
      if (!upload) throw new AppError(400, 'VALIDATION_ERROR', 'Choose a file to upload.');
      let data: Buffer;
      try {
        data = await upload.toBuffer();
      } catch {
        throw new AppError(
          413,
          'FILE_TOO_LARGE',
          `Files can be at most ${config.UPLOAD_MAX_MB} MB.`,
        );
      }
      if (data.length === 0) throw new AppError(400, 'VALIDATION_ERROR', 'That file is empty.');
      const name = cleanName(upload.filename);
      const { contentType, extension } = await identify(data, name);
      const stored = await storage.put(data, { extension });
      try {
        const [row] = await db
          .insert(files)
          .values({
            raceId: race.id,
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
        tags: ['races'],
        summary: 'Download a file (TR-7.4: only through the API, after a permission check)',
        params: fileParams,
      },
    },
    async (request, reply) => {
      const race = await loadRace(db, requireActor(request), request.params.id);
      const [file] = await db
        .select()
        .from(files)
        .where(and(eq(files.id, request.params.fileId), eq(files.raceId, race.id)));
      if (!file) throw notFound('File not found.');
      const ascii = file.originalName.replace(/[^\x20-\x7e]/g, '_');
      return reply
        .header('content-type', file.contentType)
        .header('content-length', file.sizeBytes)
        .header(
          'content-disposition',
          `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(file.originalName)}`,
        )
        .header('cache-control', 'private, no-store')
        .send(await storage.get(file.storageKey));
    },
  );

  app.delete(
    '/:id/files/:fileId',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['races'],
        summary: 'Remove a file (FR-4.7)',
        params: fileParams,
        response: { 200: z.object({ ok: z.literal(true) }), ...errors },
      },
    },
    async (request) => {
      const race = await loadManagedRace(db, requireActor(request), request.params.id);
      const [removed] = await db
        .delete(files)
        .where(and(eq(files.id, request.params.fileId), eq(files.raceId, race.id)))
        .returning({ key: files.storageKey });
      if (!removed) throw notFound('File not found.');
      await storage.delete(removed.key);
      return { ok: true as const };
    },
  );
};
