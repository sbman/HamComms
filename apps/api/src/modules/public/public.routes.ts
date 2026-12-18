import { publicEventSearchSchema, type PublicEventSummary } from '@hamcomms/shared';
import { and, asc, eq, exists, ilike, or, sql, type SQL } from 'drizzle-orm';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { requireActor } from '../../auth/auth.hooks.ts';
import { can } from '../../auth/permissions.ts';
import {
  eventTypes,
  events,
  gearCategories,
  stationGear,
  stations,
} from '../../db/schema/index.ts';
import type { RouteDeps } from '../../lib/deps.ts';
import { errorResponseSchema, forbidden } from '../../lib/errors.ts';
import {
  buildPublicSummaries,
  idParams,
  loadEvent,
  publicListingWhere,
} from '../events/events.service.ts';

/**
 * TR-3.10: the public response's own schema; the serializer drops anything
 * not listed, so no other field can reach a visitor (FR-20.3).
 */
export const publicSummarySchema = z.object({
  key: z.string(),
  eventTypeName: z.string(),
  countryCode: z.string().nullable(),
  regionName: z.string().nullable(),
  county: z.string().nullable(),
  month: z.string(),
  days: z.number(),
  stationCount: z.number(),
  positions: z.number(),
  openPositions: z.number(),
  gearNeeded: z.array(z.string()),
  requestsOpen: z.boolean(),
}) satisfies z.ZodType<PublicEventSummary>;

const PUBLIC_LIMIT = 200;

/** The public landing page's data (FR-20.1–FR-20.5) and the managers' preview (FR-4.15). */
export const publicRoutes: FastifyPluginAsyncZod<RouteDeps> = async (app, { db }) => {
  app.get(
    '/public/events',
    {
      config: { access: 'public' },
      schema: {
        tags: ['public'],
        summary: 'Upcoming public event summaries, without names, places or people (FR-20.2)',
        querystring: publicEventSearchSchema,
        response: { 200: z.object({ events: z.array(publicSummarySchema) }) },
      },
    },
    async (request) => {
      const { region, type, gear } = request.query;
      const like = (v: string) => `%${v.replace(/[%_\\]/g, '\\$&')}%`;
      const filters: (SQL | undefined)[] = [
        region
          ? or(
              ilike(events.regionName, like(region)),
              ilike(events.county, like(region)),
              ilike(events.countryCode, region),
            )
          : undefined,
        type
          ? exists(
              db
                .select({ one: sql`1` })
                .from(eventTypes)
                .where(and(eq(eventTypes.id, events.eventTypeId), eq(eventTypes.name, type))),
            )
          : undefined,
        gear
          ? exists(
              db
                .select({ one: sql`1` })
                .from(stationGear)
                .innerJoin(stations, eq(stations.id, stationGear.stationId))
                .innerJoin(gearCategories, eq(gearCategories.id, stationGear.categoryId))
                .where(and(eq(stations.eventId, events.id), eq(gearCategories.name, gear))),
            )
          : undefined,
      ];
      const rows = await db
        .select()
        .from(events)
        .where(and(publicListingWhere(), ...filters))
        .orderBy(asc(events.startDate), asc(events.id))
        .limit(PUBLIC_LIMIT);
      return { events: await buildPublicSummaries(db, rows) };
    },
  );

  app.get(
    '/events/:id/public-summary',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['events'],
        summary: 'The event’s public summary as visitors see it, for its managers (FR-4.15)',
        params: idParams,
        response: {
          200: z.object({
            summary: publicSummarySchema,
            /** Shown on the public page now; if not, why. */
            listed: z.boolean(),
            reason: z.string().nullable(),
          }),
          403: errorResponseSchema,
          404: errorResponseSchema,
        },
      },
    },
    async (request) => {
      const actor = requireActor(request);
      const event = await loadEvent(db, actor, request.params.id);
      if (!can.manageEvent(actor, event.id))
        throw forbidden('Only the event’s managers can preview its public summary.');
      const [summary] = await buildPublicSummaries(db, [event]);
      const [listed] = await db
        .select({ id: events.id })
        .from(events)
        .where(and(eq(events.id, event.id), publicListingWhere()));
      const reason = listed
        ? null
        : event.visibility !== 'public'
          ? 'Only Public events appear on the public page.'
          : !event.publicListing
            ? 'You chose to keep this event off the public page.'
            : event.status === 'draft'
              ? 'Drafts don’t appear until they are published.'
              : event.status === 'cancelled' || event.status === 'completed'
                ? 'Cancelled and completed events don’t appear.'
                : event.suspendedAt
                  ? 'The event is suspended.'
                  : 'The event has ended.';
      return { summary: summary!, listed: !!listed, reason };
    },
  );
};
