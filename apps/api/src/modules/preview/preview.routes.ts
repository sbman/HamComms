import { previewNeedsEvent, previewStartSchema, type PreviewOptions } from '@hamcomms/shared';
import { and, desc, eq, isNull } from 'drizzle-orm';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { requireActor } from '../../auth/auth.hooks.ts';
import { sessionResponseSchema } from '../../auth/auth.schemas.ts';
import { can, toSessionUser, type Actor } from '../../auth/permissions.ts';
import { actorFor, previewActor, setSessionPreview } from '../../auth/preview.ts';
import { roleStanding } from '../../auth/standing.ts';
import type { Database } from '../../db/client.ts';
import { refreshSampleData } from '../../db/sample-data.ts';
import { events, sessions, users } from '../../db/schema/index.ts';
import { AppError, errorResponseSchema, forbidden, notFound } from '../../lib/errors.ts';

interface PreviewDeps {
  /** The live database, never the sample data, even during a sample preview. */
  liveDb: Database;
  /** Where the sample data is; absent if this installation has none. */
  sampleDb?: Database | undefined;
}

const optionsSchema = z.object({
  events: z.array(z.object({ id: z.string(), name: z.string(), startDate: z.string() })),
  sampleAvailable: z.boolean(),
});

/**
 * Administrator role preview (FR-1.13): see the app as an Operator, Event
 * Coordinator, Event Organizer, Event Administrator or (with sample data)
 * Administrator. The
 * preview lives in the session; the auth hooks build the previewed Actor on
 * every request and refuse changes while it lasts.
 */
export const previewRoutes: FastifyPluginAsyncZod<PreviewDeps> = async (
  app,
  { liveDb: db, sampleDb },
) => {
  const checkAllowed = (actor: Actor) => {
    if (!can.previewRoles(actor)) throw forbidden('Only Administrators can preview roles.');
  };

  /** The signed-in Administrator behind the session (during a sample preview, the actor is someone else). */
  const sessionUser = async (actor: Actor) => {
    const [row] = await db
      .select({ user: users })
      .from(sessions)
      .innerJoin(users, eq(users.id, sessions.userId))
      .where(eq(sessions.id, actor.sessionId));
    if (!row?.user.isAdmin) throw forbidden('Only Administrators can preview roles.');
    return row.user;
  };

  app.get(
    '/preview/options',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['preview'],
        summary: 'Events and data available for a role preview (FR-1.13)',
        response: { 200: optionsSchema, 403: errorResponseSchema },
      },
    },
    async (request): Promise<PreviewOptions> => {
      checkAllowed(requireActor(request));
      const list = await db
        .select({ id: events.id, name: events.name, startDate: events.startDate })
        .from(events)
        .where(isNull(events.archivedAt))
        .orderBy(desc(events.startDate), events.name);
      return { events: list, sampleAvailable: sampleDb !== undefined };
    },
  );

  app.post(
    '/preview',
    {
      config: { access: 'authenticated', allowInPreview: true, allowWithoutTerms: true },
      schema: {
        tags: ['preview'],
        summary: 'Start (or switch) a role preview (FR-1.13)',
        body: previewStartSchema,
        response: {
          200: sessionResponseSchema,
          400: errorResponseSchema,
          403: errorResponseSchema,
          404: errorResponseSchema,
        },
      },
    },
    async (request) => {
      const actor = requireActor(request);
      checkAllowed(actor);
      const admin = await sessionUser(actor);
      const { role, data } = request.body;
      const eventId = previewNeedsEvent(role, data) ? (request.body.eventId ?? null) : null;

      if (eventId) {
        const [event] = await db
          .select({ id: events.id })
          .from(events)
          .where(and(eq(events.id, eventId), isNull(events.archivedAt)));
        if (!event) throw notFound('That event was not found.');
      }
      if (data === 'sample') {
        if (!sampleDb) {
          throw new AppError(400, 'NO_SAMPLE_DATA', 'Sample data is not set up on this server.');
        }
        await refreshSampleData(sampleDb);
      }

      const session = { previewRole: role, previewData: data, previewEventId: eventId };
      const previewed = await previewActor(
        db,
        sampleDb,
        admin,
        await roleStanding(db, admin),
        session,
      );
      if (!previewed)
        throw new AppError(400, 'PREVIEW_UNAVAILABLE', 'That preview is not available.');
      await setSessionPreview(db, actor.sessionId, { role, data, eventId });
      request.log.info({ adminId: admin.id, role, data, eventId }, 'Role preview started');
      return {
        user: toSessionUser(previewed),
      };
    },
  );

  app.delete(
    '/preview',
    {
      config: { access: 'authenticated', allowInPreview: true, allowWithoutTerms: true },
      schema: {
        tags: ['preview'],
        summary: 'End the role preview (FR-1.13)',
        response: { 200: sessionResponseSchema, 403: errorResponseSchema },
      },
    },
    async (request) => {
      const actor = requireActor(request);
      checkAllowed(actor);
      const admin = await sessionUser(actor);
      await setSessionPreview(db, actor.sessionId, null);
      return {
        user: toSessionUser(await actorFor(db, admin, await roleStanding(db, admin))),
      };
    },
  );
};
