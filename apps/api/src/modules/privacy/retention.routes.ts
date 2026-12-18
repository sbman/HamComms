import { EVENT_STATUSES } from '@hamcomms/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { requireActor } from '../../auth/auth.hooks.ts';
import type { RouteDeps } from '../../lib/deps.ts';
import { errorResponseSchema, notFound } from '../../lib/errors.ts';
import {
  archiveDueEvents,
  closeDormantAccounts,
  removeDueEvents,
  retentionView,
  sendRetentionNotices,
  setExemption,
  type RetentionDeps,
} from './retention.service.ts';

const eventRow = z.object({
  id: z.string(),
  name: z.string(),
  eventTypeName: z.string(),
  startDate: z.string(),
  endDate: z.string(),
  status: z.enum(EVENT_STATUSES),
});
const ids = z.object({ ids: z.array(z.uuid()).min(1).max(500) });
const changed = z.object({ changed: z.number() });
const errors = { 400: errorResponseSchema, 404: errorResponseSchema, 409: errorResponseSchema };

/**
 * The data retention policy's tools for Administrators (FR-15.9–FR-15.15).
 * Nothing is archived, removed or closed until an Administrator chooses it
 * here (FR-15.2).
 */
export const retentionRoutes: FastifyPluginAsyncZod<RouteDeps> = async (app, deps) => {
  const retention: RetentionDeps = {
    db: deps.db,
    config: deps.config,
    sendEmail: deps.sendEmail,
    deleteStoredFiles: deps.deleteStoredFiles,
  };

  app.get(
    '/admin/retention',
    {
      config: { access: 'admin' },
      schema: {
        tags: ['retention'],
        summary: 'What is due for archiving, removal or closing under the policy (FR-15.10)',
        response: {
          200: z.object({
            policy: z.object({
              archiveAfterMonths: z.number(),
              removeAfterYears: z.number(),
              dormantAfterYears: z.number(),
              auditKeepYears: z.number(),
              noticeDays: z.number(),
            }),
            toArchive: z.array(eventRow),
            toRemove: z.array(
              eventRow.extend({
                noticeSentAt: z.string().nullable(),
                removableFrom: z.string().nullable(),
                removable: z.boolean(),
              }),
            ),
            exempt: z.array(
              eventRow.extend({ reason: z.string(), exemptAt: z.string().nullable() }),
            ),
            toClose: z.array(
              z.object({
                id: z.string(),
                fullName: z.string(),
                callsign: z.string().nullable(),
                lastLoginAt: z.string().nullable(),
                noticeSentAt: z.string().nullable(),
                closableFrom: z.string().nullable(),
                blocked: z.string().nullable(),
                closable: z.boolean(),
              }),
            ),
          }),
        },
      },
    },
    async () => retentionView(deps.db),
  );

  app.post(
    '/admin/retention/archive',
    {
      config: { access: 'admin' },
      schema: {
        tags: ['retention'],
        summary: 'Archive events that are due (FR-15.11)',
        body: ids,
        response: { 200: changed, ...errors },
      },
    },
    async (request) => ({
      changed: await archiveDueEvents(deps.db, request.body.ids, requireActor(request)),
    }),
  );

  app.post(
    '/admin/retention/remove',
    {
      config: { access: 'admin' },
      schema: {
        tags: ['retention'],
        summary:
          'Permanently remove archived events that are due and past their notice (FR-15.11, FR-15.12)',
        body: ids,
        response: { 200: changed, ...errors },
      },
    },
    async (request) => ({
      changed: await removeDueEvents(retention, request.body.ids, requireActor(request)),
    }),
  );

  app.post(
    '/admin/retention/close',
    {
      config: { access: 'admin' },
      schema: {
        tags: ['retention'],
        summary: 'Close dormant accounts that were warned and haven’t signed in since (FR-15.15)',
        body: ids,
        response: { 200: changed, ...errors },
      },
    },
    async (request) => ({
      changed: await closeDormantAccounts(retention, request.body.ids, requireActor(request)),
    }),
  );

  app.post(
    '/admin/retention/notices',
    {
      config: { access: 'admin' },
      schema: {
        tags: ['retention'],
        summary:
          'Send the removal and closing notices now, rather than overnight (FR-15.13, FR-15.15)',
        response: { 200: z.object({ sent: z.number() }) },
      },
    },
    async () => ({ sent: await sendRetentionNotices(retention) }),
  );

  app.put(
    '/admin/retention/exempt/:eventId',
    {
      config: { access: 'admin' },
      schema: {
        tags: ['retention'],
        summary: 'Keep an archived event for reference, with a reason (FR-15.14)',
        params: z.object({ eventId: z.uuid() }),
        body: z.object({ reason: z.string().trim().min(3).max(500) }),
        response: { 200: z.object({ ok: z.literal(true) }), ...errors },
      },
    },
    async (request) => {
      const done = await setExemption(
        deps.db,
        request.params.eventId,
        request.body.reason,
        requireActor(request),
      );
      if (!done) throw notFound('Event not found.');
      return { ok: true as const };
    },
  );

  app.delete(
    '/admin/retention/exempt/:eventId',
    {
      config: { access: 'admin' },
      schema: {
        tags: ['retention'],
        summary: 'Lift an exemption from removal (FR-15.14)',
        params: z.object({ eventId: z.uuid() }),
        response: { 200: z.object({ ok: z.literal(true) }), ...errors },
      },
    },
    async (request) => {
      const done = await setExemption(deps.db, request.params.eventId, null, requireActor(request));
      if (!done) throw notFound('Event not found.');
      return { ok: true as const };
    },
  );
};
