import { mapSource } from '../../maps/map-data.ts';
import multipart from '@fastify/multipart';
import { settingsSchema } from '@hamcomms/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { requireActor } from '../../auth/auth.hooks.ts';
import { diff, recordAudit } from '../../lib/audit.ts';
import type { RouteDeps } from '../../lib/deps.ts';
import { AppError, errorResponseSchema, notFound } from '../../lib/errors.ts';
import { readUpload } from '../../lib/uploads.ts';
import { APP_VERSION } from '../../version.ts';
import { getSettings, updateSettings } from './settings.repository.ts';

// Responses carry plain values: the input schema's transforms don't serialize.
const viewSchema = settingsSchema.extend({
  hasLogo: z.boolean(),
  donationUrl: z.string().nullable(),
  limitEmailsPerMonth: z.number().nullable(),
  /** The running version, for Administrators. */
  version: z.string(),
});
const LOGO_MAX_MB = 1;
const errors = {
  400: errorResponseSchema,
  413: errorResponseSchema,
  415: errorResponseSchema,
};

/** Organization settings (NFR-3.5): editable by Administrators; the name and logo are public. */
export const settingsRoutes: FastifyPluginAsyncZod<RouteDeps> = async (
  app,
  { db, storage, config },
) => {
  await app.register(multipart, {
    limits: { files: 1, fields: 0, fileSize: LOGO_MAX_MB * 1024 * 1024 },
  });

  const view = async () => {
    const s = await getSettings(db);
    return {
      organizationName: s.organizationName,
      defaultTimeZone: s.defaultTimeZone,
      tshirtSizes: s.tshirtSizes,
      invitationExpiryDays: s.invitationExpiryDays,
      sessionInactivityMinutes: s.sessionInactivityMinutes,
      reportEditDays: s.reportEditDays,
      eventInvitationsPerWeek: s.eventInvitationsPerWeek,
      inviteMinAccountDays: s.inviteMinAccountDays,
      memberInvitationsPerWeek: s.memberInvitationsPerWeek,
      licenceCheckEnabled: s.licenceCheckEnabled,
      voucherResponseDays: s.voucherResponseDays,
      requestRetryDays: s.requestRetryDays,
      requestRetentionDays: s.requestRetentionDays,
      archiveAfterMonths: s.archiveAfterMonths,
      removeAfterYears: s.removeAfterYears,
      dormantAfterYears: s.dormantAfterYears,
      auditKeepYears: s.auditKeepYears,
      retentionNoticeDays: s.retentionNoticeDays,
      donationUrl: s.donationUrl,
      limitDatabaseGb: s.limitDatabaseGb,
      limitStorageGb: s.limitStorageGb,
      limitEmailsPerMonth: s.limitEmailsPerMonth,
      limitClassAOps: s.limitClassAOps,
      limitClassBOps: s.limitClassBOps,
      usageWarnPercent: s.usageWarnPercent,
      hasLogo: s.logoKey !== null,
      version: APP_VERSION,
    };
  };

  app.get(
    '/branding',
    {
      config: { access: 'public' },
      schema: {
        tags: ['settings'],
        summary:
          'The organization’s name, whether it has a logo, and where to donate, for every page (FR-20.7)',
        response: {
          200: z.object({
            organizationName: z.string(),
            hasLogo: z.boolean(),
            donationUrl: z.string().nullable(),
            sourceUrl: z.string(),
            /** TR-13.13: where maps come from; null when maps are off. */
            map: z.object({ tilesUrl: z.string(), assetsUrl: z.string() }).nullable(),
          }),
        },
      },
    },
    async () => {
      const { organizationName, hasLogo, donationUrl } = await view();
      // AGPL-3.0 §13: everyone using the site can find its source.
      return {
        organizationName,
        hasLogo,
        donationUrl,
        sourceUrl: config.SOURCE_CODE_URL,
        map: mapSource(config),
      };
    },
  );

  app.get(
    '/branding/logo',
    {
      config: { access: 'public' },
      schema: { tags: ['settings'], summary: 'The organization’s logo image' },
    },
    async (_request, reply) => {
      const s = await getSettings(db);
      if (!s.logoKey || !s.logoContentType) throw notFound('No logo.');
      return reply
        .header('content-type', s.logoContentType)
        .header('cache-control', 'public, max-age=300')
        .send(await storage.get(s.logoKey));
    },
  );

  app.get(
    '/admin/settings',
    {
      config: { access: 'admin' },
      schema: {
        tags: ['settings'],
        summary: 'All organization settings (NFR-3.5)',
        response: { 200: viewSchema },
      },
    },
    view,
  );

  app.put(
    '/admin/settings',
    {
      config: { access: 'admin' },
      schema: {
        tags: ['settings'],
        summary: 'Change organization settings (NFR-3.5)',
        body: settingsSchema,
        response: { 200: viewSchema, ...errors },
      },
    },
    async (request) => {
      const actor = requireActor(request);
      const before = await getSettings(db);
      await updateSettings(db, request.body);
      const changes = diff(before, request.body, [
        'organizationName',
        'defaultTimeZone',
        'tshirtSizes',
        'invitationExpiryDays',
        'sessionInactivityMinutes',
        'reportEditDays',
        'eventInvitationsPerWeek',
        'inviteMinAccountDays',
        'memberInvitationsPerWeek',
        'licenceCheckEnabled',
        'voucherResponseDays',
        'requestRetryDays',
        'requestRetentionDays',
        'archiveAfterMonths',
        'removeAfterYears',
        'dormantAfterYears',
        'auditKeepYears',
        'retentionNoticeDays',
        'donationUrl',
        'limitDatabaseGb',
        'limitStorageGb',
        'limitEmailsPerMonth',
        'limitClassAOps',
        'limitClassBOps',
        'usageWarnPercent',
      ]);
      if (Object.keys(changes).length > 0)
        await recordAudit(db, actor, {
          action: 'update',
          entityType: 'settings',
          entityId: before.id,
          label: 'Organization settings',
          changes,
        });
      return view();
    },
  );

  app.post(
    '/admin/settings/logo',
    {
      config: { access: 'admin' },
      schema: {
        tags: ['settings'],
        summary: 'Upload the organization’s logo: PNG, JPEG or WebP, up to 1 MB (NFR-3.5)',
        consumes: ['multipart/form-data'],
        response: { 200: viewSchema, ...errors },
      },
    },
    async (request) => {
      const actor = requireActor(request);
      const { data, contentType, extension } = await readUpload(request, LOGO_MAX_MB);
      // Raster images only: an SVG could carry script.
      if (!['image/png', 'image/jpeg', 'image/webp'].includes(contentType))
        throw new AppError(415, 'FILE_TYPE_NOT_ALLOWED', 'Use a PNG, JPEG or WebP image.');
      const before = await getSettings(db);
      const stored = await storage.put(data, { extension });
      await updateSettings(db, { logoKey: stored.key, logoContentType: contentType });
      if (before.logoKey) await storage.delete(before.logoKey);
      await recordAudit(db, actor, {
        action: 'update',
        entityType: 'settings',
        entityId: before.id,
        label: 'Organization logo',
        changes: { logo: before.logoKey ? 'replaced' : 'added' },
      });
      return view();
    },
  );

  app.delete(
    '/admin/settings/logo',
    {
      config: { access: 'admin' },
      schema: {
        tags: ['settings'],
        summary: 'Remove the organization’s logo',
        response: { 200: viewSchema, ...errors },
      },
    },
    async (request) => {
      const actor = requireActor(request);
      const before = await getSettings(db);
      if (before.logoKey) {
        await updateSettings(db, { logoKey: null, logoContentType: null });
        await storage.delete(before.logoKey);
        await recordAudit(db, actor, {
          action: 'update',
          entityType: 'settings',
          entityId: before.id,
          label: 'Organization logo',
          changes: { logo: 'removed' },
        });
      }
      return view();
    },
  );
};
