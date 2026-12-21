import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import Fastify, { type FastifyBaseLogger } from 'fastify';
import {
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from 'fastify-type-provider-zod';
import { registerAuth } from './auth/auth.hooks.ts';
import { authRoutes } from './auth/auth.routes.ts';
import { emailChangeRoutes } from './auth/email-change.routes.ts';
import { mfaRoutes } from './auth/mfa.routes.ts';
import { createHibpBreachCheck, noBreachCheck, type BreachCheck } from './auth/passwords.ts';
import { resolveFromRoot, type Config } from './config.ts';
import { switchableDb, type Database } from './db/client.ts';
import { enqueueEmail } from './email/email.jobs.ts';
import type { EmailMessage } from './email/mailer.ts';
import { checkCallsignChange } from './modules/profile/callsign-changes.ts';
import { QUEUES, type Queue } from './jobs/queue.ts';
import type { RouteDeps } from './lib/deps.ts';
import { clientErrorRoutes } from './modules/client-errors/client-errors.routes.ts';
import { createErrorReporter, type ErrorReporter } from './lib/error-tracking.ts';
import { devRoutes } from './modules/dev/dev.routes.ts';
import { frequencyRoutes } from './modules/frequencies/frequencies.routes.ts';
import { gearRoutes } from './modules/gear/gear.routes.ts';
import { healthRoutes } from './modules/health/health.routes.ts';
import { invitationRoutes } from './modules/invitations/invitations.routes.ts';
import { importRoutes } from './modules/invitations/import.routes.ts';
import { operatorRoutes } from './modules/operators/operators.routes.ts';
import { profileRoutes } from './modules/profile/profile.routes.ts';
import { eventFileRoutes } from './modules/events/files.routes.ts';
import { createNominatimGeocoder, noGeocoder, type Geocoder } from './places/geocoder.ts';
import { placeRoutes } from './modules/places/places.routes.ts';
import { eventTypeRoutes } from './modules/event-types/event-types.routes.ts';
import { clubRoutes } from './modules/groups/clubs.routes.ts';
import { helperRoutes } from './modules/helpers/helpers.routes.ts';
import { createLicenceSources } from './modules/invitation-requests/requests.jobs.ts';
import { invitationRequestRoutes } from './modules/invitation-requests/requests.routes.ts';
import { privacyRoutes } from './modules/privacy/privacy.routes.ts';
import { deleteFiles } from './modules/privacy/retention.jobs.ts';
import { retentionRoutes } from './modules/privacy/retention.routes.ts';
import { r2AnalyticsFrom, r2PricesFrom, type R2Analytics } from './modules/usage/r2-analytics.ts';
import { usageRoutes } from './modules/usage/usage.routes.ts';
import { homeRoutes } from './modules/home/home.routes.ts';
import { createBackupStore, type BackupStore } from './backups/store.ts';
import { publicRoutes } from './modules/public/public.routes.ts';
import {
  processRequest,
  type RequestDeps,
} from './modules/invitation-requests/requests.service.ts';
import type { LicenceSource } from './licences/licences.ts';
import { groupRoutes } from './modules/groups/groups.routes.ts';
import { eventInvitationRoutes } from './modules/events/event-invitations.routes.ts';
import { eventAdminRoutes } from './modules/event-admin/event-admin.routes.ts';
import { eventOwnershipRoutes } from './modules/events/ownership.routes.ts';
import { eventRoutes } from './modules/events/events.routes.ts';
import { requestRoutes } from './modules/requests/requests.routes.ts';
import { archiveRoutes } from './modules/archive/archive.routes.ts';
import { auditRoutes } from './modules/audit/audit.routes.ts';
import { exportRoutes } from './modules/exports/exports.routes.ts';
import { settingsRoutes } from './modules/settings/settings.routes.ts';
import { previewRoutes } from './modules/preview/preview.routes.ts';
import { historyRoutes } from './modules/history/history.routes.ts';
import { reportRoutes } from './modules/reports/reports.routes.ts';
import { scheduleRoutes } from './modules/schedule/schedule.routes.ts';
import { staffingRoutes } from './modules/staffing/staffing.routes.ts';
import { stationRoutes } from './modules/stations/stations.routes.ts';
import { userRoutes } from './modules/users/users.routes.ts';
import { registerErrorHandler } from './plugins/error-handler.ts';
import { registerOpenApi } from './plugins/openapi.ts';
import { registerWebApp } from './plugins/web-app.ts';
import {
  mapConnectOrigin,
  mapFileSize,
  registerMapData,
  type MapDataLimits,
} from './maps/map-data.ts';
import { createStorage, type FileStorage } from './storage/storage.ts';

export interface AppDeps {
  config: Config;
  db: Database;
  /**
   * The role preview's sample data (FR-1.13): the same database, searching the
   * sample schema first. Omit to offer only live-data previews.
   */
  sampleDb?: Database;
  /** Omit to disable logging, e.g. in tests. */
  logger?: FastifyBaseLogger;
  queue?: Queue;
  storage?: FileStorage;
  /** Overrides how email is sent (default: queue it). Tests record messages instead. */
  sendEmail?: (message: EmailMessage) => Promise<unknown>;
  /** Error tracking (TR-11.13); default: the DSN in the configuration, if any. */
  errorReporter?: ErrorReporter;
  /** Overrides the breached-password check (default: Have I Been Pwned, if enabled). */
  breachCheck?: BreachCheck;
  /** Place lookups; defaults to Nominatim at `GEOCODER_URL` (TR-13.6). */
  geocoder?: Geocoder;
  /** The licence check's sources; default callook.info (TR-13.1). */
  licenceSources?: LicenceSource[];
  /** The backups' store, for the Usage page; default from the configuration (null: none). */
  backupStore?: BackupStore | null;
  /** FR-16.7: R2 figures; default from the configuration (null: not configured). */
  r2Analytics?: R2Analytics | null;
  /** TR-13.16: limits on map data; tests pass small ones. */
  mapDataLimits?: MapDataLimits;
}

/** True when the development role switcher should be available (TR-12.7). */
export const devSwitcherEnabled = (config: Config) =>
  config.NODE_ENV === 'development' && config.DEV_ROLE_SWITCHER;

export async function buildApp(deps: AppDeps) {
  const { config, db, logger, queue } = deps;
  const app = Fastify({
    ...(logger ? { loggerInstance: logger } : { logger: false }),
    // Behind Caddy or the hosting platform's proxy: real client addresses for
    // rate limits and logs.
    trustProxy: (_address: string, hop: number) => hop < config.TRUST_PROXY_HOPS,
  }).withTypeProvider<ZodTypeProvider>();

  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  const reporter =
    deps.errorReporter ??
    createErrorReporter(config.ERROR_TRACKING_DSN, { environment: config.NODE_ENV });
  registerErrorHandler(app, reporter);

  // TR-5.14: security headers. API responses are data, never pages, so the
  // policy forbids loading anything; the docs page sets its own policy.
  await app.register(helmet, {
    frameguard: { action: 'deny' },
    contentSecurityPolicy: {
      useDefaults: false,
      directives: {
        defaultSrc: ["'none'"],
        frameAncestors: ["'none'"],
        baseUri: ["'none'"],
        formAction: ["'none'"],
      },
    },
  });
  await app.register(rateLimit, { global: false });
  await registerOpenApi(app, config.NODE_ENV !== 'production');
  await registerAuth(app, { db, sampleDb: deps.sampleDb });

  const routeDeps: RouteDeps = {
    config,
    // Switches to the sample data during a sample-data role preview (FR-1.13).
    db: switchableDb(db),
    storage: deps.storage ?? createStorage(config),
    sendEmail:
      deps.sendEmail ??
      ((message) => {
        if (!queue) throw new Error('No email queue configured.');
        return enqueueEmail(queue, message);
      }),
    breachCheck:
      deps.breachCheck ??
      (config.PASSWORD_BREACH_CHECK ? createHibpBreachCheck(app.log) : noBreachCheck),
    geocoder:
      deps.geocoder ??
      (config.GEOCODER_URL === 'off'
        ? noGeocoder
        : createNominatimGeocoder(config.GEOCODER_URL, config.APP_URL)),
    // Without a queue (tests), the request is decided at once.
    processInvitationRequest: (id) =>
      queue ? queue.send(QUEUES.invitationRequest, { id }) : processRequest(requestDeps, id),
    deleteStoredFiles: (keys) =>
      queue ? queue.send(QUEUES.filesDelete, { keys }) : deleteFiles(routeDeps.storage, keys),
    checkCallsign: (id) =>
      queue ? queue.send(QUEUES.callsignCheck, { id }) : checkCallsignChange(requestDeps, id),
  };
  const requestDeps: RequestDeps = {
    db,
    config,
    sendEmail: routeDeps.sendEmail,
    licenceSources: deps.licenceSources ?? createLicenceSources(config),
  };

  await app.register(healthRoutes, { db });

  // Versioned API (TR-1.5).
  await app.register(
    async (v1) => {
      await v1.register(authRoutes, { ...routeDeps, prefix: '/auth' });
      await v1.register(mfaRoutes, { ...routeDeps, prefix: '/auth' });
      await v1.register(emailChangeRoutes, { ...routeDeps, prefix: '/auth' });
      await v1.register(invitationRoutes, { ...routeDeps, prefix: '/invitations' });
      await v1.register(importRoutes, { ...routeDeps, prefix: '/invitations' });
      await v1.register(userRoutes, { ...routeDeps, prefix: '/users' });
      await v1.register(eventRoutes, { ...routeDeps, prefix: '/events' });
      await v1.register(eventOwnershipRoutes, { ...routeDeps, prefix: '/events' });
      await v1.register(eventAdminRoutes, routeDeps);
      await v1.register(placeRoutes, routeDeps);
      await v1.register(eventTypeRoutes, routeDeps);
      await v1.register(groupRoutes, routeDeps);
      await v1.register(clubRoutes, routeDeps);
      await v1.register(helperRoutes, routeDeps);
      await v1.register(invitationRequestRoutes, { ...routeDeps, requestDeps });
      await v1.register(publicRoutes, routeDeps);
      await v1.register(privacyRoutes, routeDeps);
      await v1.register(retentionRoutes, routeDeps);
      await v1.register(homeRoutes, routeDeps);
      await v1.register(usageRoutes, {
        ...routeDeps,
        usage: {
          backupStore:
            deps.backupStore !== undefined ? deps.backupStore : createBackupStore(config),
          r2: deps.r2Analytics !== undefined ? deps.r2Analytics : r2AnalyticsFrom(config),
          prices: r2PricesFrom(config),
          mapFileBytes: mapFileSize(config),
        },
      });
      await v1.register(eventInvitationRoutes, { ...routeDeps, prefix: '/events' });
      await v1.register(stationRoutes, { ...routeDeps, prefix: '/events' });
      await v1.register(eventFileRoutes, { ...routeDeps, prefix: '/events' });
      await v1.register(frequencyRoutes, { ...routeDeps, prefix: '/events' });
      await v1.register(requestRoutes, routeDeps);
      await v1.register(staffingRoutes, routeDeps);
      await v1.register(scheduleRoutes, routeDeps);
      await v1.register(reportRoutes, routeDeps);
      await v1.register(historyRoutes, routeDeps);
      await v1.register(archiveRoutes, routeDeps);
      await v1.register(auditRoutes, routeDeps);
      await v1.register(exportRoutes, routeDeps);
      await v1.register(settingsRoutes, routeDeps);
      await v1.register(previewRoutes, { liveDb: db, sampleDb: deps.sampleDb });
      await v1.register(clientErrorRoutes, { reporter });
      await v1.register(profileRoutes, routeDeps);
      await v1.register(gearRoutes, routeDeps);
      await v1.register(operatorRoutes, { ...routeDeps, prefix: '/operators' });
    },
    { prefix: '/api/v1' },
  );

  if (devSwitcherEnabled(config)) {
    await app.register(devRoutes, { ...routeDeps, prefix: '/api/dev' });
  }

  // Production: the API also serves the built web app (TR-11.1).
  await registerMapData(app, config, deps.mapDataLimits);
  if (config.WEB_DIST_PATH)
    await registerWebApp(app, resolveFromRoot(config.WEB_DIST_PATH), mapConnectOrigin(config));

  return app;
}

export type App = Awaited<ReturnType<typeof buildApp>>;
