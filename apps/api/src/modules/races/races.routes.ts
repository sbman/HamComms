import { and, asc, inArray, isNull } from 'drizzle-orm';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { requireActor } from '../../auth/auth.hooks.ts';
import { races } from '../../db/schema/index.ts';
import type { RouteDeps } from '../../lib/deps.ts';

const raceSummarySchema = z.object({
  id: z.string(),
  name: z.string(),
  startDate: z.string(),
  timeZone: z.string(),
});

/**
 * Race list. Phase 3 needs it to choose races for Race Organizer invitations;
 * Phase 5 adds the full race details and management (FR-4).
 */
export const raceRoutes: FastifyPluginAsyncZod<RouteDeps> = async (app, { db }) => {
  app.get(
    '/',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['races'],
        summary: 'Races the signed-in user can see (FR-4.9)',
        response: { 200: z.object({ races: z.array(raceSummarySchema) }) },
      },
    },
    async (request) => {
      const actor = requireActor(request);
      // FR-4.9: Race Organizers see only their linked races.
      const linked = [...actor.organizerRaceIds];
      if (actor.kind === 'organizer' && linked.length === 0) return { races: [] };
      const visible = actor.kind === 'organizer' ? inArray(races.id, linked) : undefined;
      const rows = await db
        .select({
          id: races.id,
          name: races.name,
          startDate: races.startDate,
          timeZone: races.timeZone,
        })
        .from(races)
        .where(and(isNull(races.archivedAt), visible))
        .orderBy(asc(races.startDate));
      return { races: rows };
    },
  );
};
