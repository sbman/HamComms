import multipart from '@fastify/multipart';
import { reportQuerySchema, reportSchema, reportUpdateSchema } from '@hamcomms/shared';
import { and, asc, count, eq, isNull, sql } from 'drizzle-orm';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { requireActor } from '../../auth/auth.hooks.ts';
import { files, events, reports, users } from '../../db/schema/index.ts';
import { recordAudit } from '../../lib/audit.ts';
import type { RouteDeps } from '../../lib/deps.ts';
import { AppError, errorResponseSchema, notFound } from '../../lib/errors.ts';
import { readUpload, sendFile } from '../../lib/uploads.ts';
import { loadEvent } from '../events/events.service.ts';
import {
  checkCanWrite,
  listReports,
  loadOwnEditable,
  reportDetail,
  reportOptions,
  requireReader,
  visibleReports,
} from './reports.service.ts';

const errors = {
  400: errorResponseSchema,
  403: errorResponseSchema,
  404: errorResponseSchema,
  409: errorResponseSchema,
  413: errorResponseSchema,
  415: errorResponseSchema,
};
const idParams = z.object({ id: z.uuid() });
const fileParams = z.object({ id: z.uuid(), fileId: z.uuid() });
const MAX_ATTACHMENTS = 20;

const summarySchema = z.object({
  id: z.string(),
  event: z.object({
    id: z.string(),
    name: z.string(),
    startDate: z.string(),
    timeZone: z.string(),
  }),
  station: z.object({ id: z.string().nullable(), label: z.string() }).nullable(),
  author: z
    .object({ id: z.string(), fullName: z.string(), callsign: z.string().nullable() })
    .nullable(),
  submittedAt: z.string(),
  updatedAt: z.string(),
  excerpt: z.string(),
  attachmentCount: z.number(),
});
const fileSchema = z.object({
  id: z.string(),
  name: z.string(),
  contentType: z.string(),
  sizeBytes: z.number(),
});
const detailSchema = summarySchema.extend({
  wentWell: z.string().nullable(),
  issues: z.string().nullable(),
  recommendations: z.string().nullable(),
  files: z.array(fileSchema),
  canEdit: z.boolean(),
  editableUntil: z.string(),
});

/** After-action reports (FR-13). */
export const reportRoutes: FastifyPluginAsyncZod<RouteDeps> = async (
  app,
  { db, storage, config },
) => {
  await app.register(multipart, {
    limits: { files: 1, fields: 0, fileSize: config.UPLOAD_MAX_MB * 1024 * 1024 },
  });

  app.get(
    '/reports',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['reports'],
        summary: 'Browse, filter and search reports, newest event first (FR-13.5, FR-13.6, TR-4.8)',
        querystring: reportQuerySchema,
        response: {
          200: z.object({
            reports: z.array(summarySchema),
            total: z.number(),
            page: z.number(),
            pageSize: z.number(),
          }),
          ...errors,
        },
      },
    },
    async (request) => {
      requireReader(requireActor(request));
      return listReports(db, requireActor(request), request.query);
    },
  );

  app.get(
    '/reports/filters',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['reports'],
        summary: 'Events, stations and authors that have reports, for the filters (FR-13.6)',
        querystring: z.object({ eventId: z.uuid().optional() }),
        response: {
          200: z.object({
            events: z.array(z.object({ id: z.string(), name: z.string(), startDate: z.string() })),
            stations: z.array(z.object({ id: z.string(), label: z.string() })),
            authors: z.array(
              z.object({ id: z.string(), fullName: z.string(), callsign: z.string().nullable() }),
            ),
          }),
          ...errors,
        },
      },
    },
    async (request) => {
      const actor = requireActor(request);
      requireReader(actor);
      const visible = visibleReports(actor);
      const eventRows = await db
        .selectDistinct({ id: events.id, name: events.name, startDate: events.startDate })
        .from(reports)
        .innerJoin(events, eq(events.id, reports.eventId))
        .where(visible)
        .orderBy(sql`${events.startDate} DESC`, asc(events.name));
      const { eventId } = request.query;
      const stationRows = eventId
        ? await db
            .selectDistinct({ id: reports.stationId, label: reports.stationLabel })
            .from(reports)
            .innerJoin(events, eq(events.id, reports.eventId))
            .where(and(visible, eq(reports.eventId, eventId)))
            .orderBy(asc(reports.stationLabel))
        : [];
      const authorRows = await db
        .selectDistinct({ id: users.id, fullName: users.fullName, callsign: users.callsign })
        .from(reports)
        .innerJoin(events, eq(events.id, reports.eventId))
        .innerJoin(users, eq(users.id, reports.authorId))
        .where(visible)
        .orderBy(asc(users.fullName));
      return {
        events: eventRows,
        stations: stationRows.flatMap((s) =>
          s.id && s.label ? [{ id: s.id, label: s.label }] : [],
        ),
        authors: authorRows,
      };
    },
  );

  app.get(
    '/reports/:id',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['reports'],
        summary: 'Read a report (FR-13.5)',
        params: idParams,
        response: { 200: detailSchema, ...errors },
      },
    },
    async (request) => {
      const actor = requireActor(request);
      requireReader(actor);
      return reportDetail(db, actor, request.params.id);
    },
  );

  app.get(
    '/events/:id/report-options',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['reports'],
        summary: 'What you can report on for this event (FR-13.1, FR-13.3, FR-13.7)',
        params: idParams,
        response: {
          200: z.object({
            reason: z.string().nullable(),
            stations: z.array(
              z.object({
                id: z.string(),
                number: z.number(),
                name: z.string(),
                reportId: z.string().nullable(),
              }),
            ),
            eventLevel: z.object({ allowed: z.boolean(), reportId: z.string().nullable() }),
          }),
          ...errors,
        },
      },
    },
    async (request) => {
      const actor = requireActor(request);
      requireReader(actor);
      const event = await loadEvent(db, actor, request.params.id);
      return reportOptions(db, actor, event);
    },
  );

  app.post(
    '/events/:id/reports',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['reports'],
        summary:
          'Submit a report for a station you worked, or an event-level report (FR-13.1–13.3, FR-13.7)',
        params: idParams,
        body: reportSchema,
        response: { 201: z.object({ id: z.string() }), ...errors },
      },
    },
    async (request, reply) => {
      const actor = requireActor(request);
      requireReader(actor);
      const event = await loadEvent(db, actor, request.params.id, { write: true });
      const { stationId, ...sections } = request.body;
      const stationLabel = await checkCanWrite(db, actor, event, stationId);
      const [existing] = await db
        .select({ id: reports.id })
        .from(reports)
        .where(
          and(
            eq(reports.eventId, event.id),
            eq(reports.authorId, actor.userId),
            stationId ? eq(reports.stationId, stationId) : isNull(reports.stationId),
          ),
        );
      if (existing)
        throw new AppError(
          409,
          'REPORT_EXISTS',
          'You already wrote this report; change it instead.',
        );
      const [row] = await db
        .insert(reports)
        .values({ eventId: event.id, stationId, stationLabel, authorId: actor.userId, ...sections })
        .returning({ id: reports.id });
      await recordAudit(db, actor, {
        action: 'create',
        entityType: 'report',
        eventId: event.id,
        entityId: row!.id,
        label: `${event.name}: ${stationLabel ?? 'Event report'}`,
      });
      return reply.status(201).send({ id: row!.id });
    },
  );

  app.put(
    '/reports/:id',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['reports'],
        summary: 'Change your report while the edit window is open (FR-13.4)',
        params: idParams,
        body: reportUpdateSchema,
        response: { 200: z.object({ ok: z.literal(true) }), ...errors },
      },
    },
    async (request) => {
      const actor = requireActor(request);
      const report = await loadOwnEditable(db, actor, request.params.id);
      await db.update(reports).set(request.body).where(eq(reports.id, report.id));
      return { ok: true as const };
    },
  );

  app.post(
    '/reports/:id/files',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['reports'],
        summary: 'Attach a photo, log or document to your report (FR-13.2, NFR-2.7)',
        consumes: ['multipart/form-data'],
        params: idParams,
        response: { 201: fileSchema, ...errors },
      },
    },
    async (request, reply) => {
      const actor = requireActor(request);
      const report = await loadOwnEditable(db, actor, request.params.id);
      const [{ total } = { total: 0 }] = await db
        .select({ total: count() })
        .from(files)
        .where(eq(files.reportId, report.id));
      if (total >= MAX_ATTACHMENTS)
        throw new AppError(
          409,
          'TOO_MANY_FILES',
          `A report can have at most ${MAX_ATTACHMENTS} files.`,
        );
      const { data, name, contentType, extension } = await readUpload(
        request,
        config.UPLOAD_MAX_MB,
      );
      const stored = await storage.put(data, { extension });
      try {
        const [row] = await db
          .insert(files)
          .values({
            eventId: report.eventId,
            reportId: report.id,
            uploadedBy: actor.userId,
            originalName: name,
            contentType,
            sizeBytes: stored.sizeBytes,
            storageKey: stored.key,
          })
          .returning();
        return await reply
          .status(201)
          .send({ id: row!.id, name, contentType, sizeBytes: stored.sizeBytes });
      } catch (err) {
        await storage.delete(stored.key);
        throw err;
      }
    },
  );

  app.get(
    '/reports/:id/files/:fileId',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['reports'],
        summary: 'Download a report attachment (TR-7.4)',
        params: fileParams,
      },
    },
    async (request, reply) => {
      const actor = requireActor(request);
      requireReader(actor);
      // Reading the report checks it is visible to this reader.
      await reportDetail(db, actor, request.params.id);
      const [file] = await db
        .select()
        .from(files)
        .where(and(eq(files.id, request.params.fileId), eq(files.reportId, request.params.id)));
      if (!file) throw notFound('File not found.');
      return sendFile(reply, file, await storage.get(file.storageKey));
    },
  );

  app.delete(
    '/reports/:id/files/:fileId',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['reports'],
        summary: 'Remove an attachment from your report (FR-13.4)',
        params: fileParams,
        response: { 200: z.object({ ok: z.literal(true) }), ...errors },
      },
    },
    async (request) => {
      const actor = requireActor(request);
      const report = await loadOwnEditable(db, actor, request.params.id);
      const [removed] = await db
        .delete(files)
        .where(and(eq(files.id, request.params.fileId), eq(files.reportId, report.id)))
        .returning({ key: files.storageKey });
      if (!removed) throw notFound('File not found.');
      await storage.delete(removed.key);
      return { ok: true as const };
    },
  );
};
