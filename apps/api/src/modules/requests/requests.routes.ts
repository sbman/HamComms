import {
  AVAILABILITIES,
  GEAR_ICON_NAMES,
  EVENT_STATUSES,
  eventRequestSchema,
  REQUEST_STATUSES,
  zonedToUtc,
} from '@hamcomms/shared';
import { and, asc, desc, eq, inArray, isNull } from 'drizzle-orm';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { requireActor } from '../../auth/auth.hooks.ts';
import type { Actor } from '../../auth/permissions.ts';
import { can } from '../../auth/permissions.ts';
import type { Database } from '../../db/client.ts';
import {
  assignments,
  gearItems,
  eventRequests,
  events,
  requestGear,
  requestStations,
  stations,
  type Event,
} from '../../db/schema/index.ts';
import type { RouteDeps } from '../../lib/deps.ts';
import { AppError, errorResponseSchema, forbidden } from '../../lib/errors.ts';
import { withdrawnEmail } from '../../email/templates/staffing-emails.ts';
import { loadEvent } from '../events/events.service.ts';
import { coordinatorEmails } from '../staffing/staffing.service.ts';
import { describeRequest, findRequest, eventStart, requestWindow } from './requests.service.ts';

const myRequestSchema = z.object({
  id: z.string(),
  availability: z.enum(AVAILABILITIES),
  status: z.enum(REQUEST_STATUSES),
  stations: z.array(z.object({ id: z.string(), number: z.number(), name: z.string() })),
  anyStation: z.boolean(),
  gear: z.array(
    z.object({
      id: z.string(),
      description: z.string(),
      icon: z.enum(GEAR_ICON_NAMES).nullable(),
    }),
  ),
  availableFrom: z.string().nullable(),
  availableUntil: z.string().nullable(),
  notes: z.string().nullable(),
  updatedAt: z.string(),
});
const windowSchema = z.object({
  canCreate: z.boolean(),
  canChange: z.boolean(),
  reason: z.string().nullable(),
});
const responseSchema = z.object({ request: myRequestSchema.nullable(), window: windowSchema });
const errors = {
  400: errorResponseSchema,
  403: errorResponseSchema,
  404: errorResponseSchema,
  409: errorResponseSchema,
};
const eventParams = z.object({ id: z.uuid() });

type RequestInput = z.output<typeof eventRequestSchema>;

const closed = (reason: string | null) =>
  new AppError(409, 'REQUESTS_CLOSED', reason ?? 'Requests are closed for this event.');

/** Only operators work events (FR-1.8); Event Organizers don't make requests. */
function requireOperator(actor: Actor) {
  if (!can.requestToWork(actor)) throw forbidden('Event Organizers don’t request to work events.');
}

/** Stations must belong to the event; gear must belong to the operator. */
async function checkChoices(db: Database, event: Event, userId: string, input: RequestInput) {
  if (input.stationIds.length > 0) {
    const found = await db
      .select({ id: stations.id })
      .from(stations)
      .where(and(eq(stations.eventId, event.id), inArray(stations.id, input.stationIds)));
    if (found.length !== input.stationIds.length)
      throw new AppError(400, 'VALIDATION_ERROR', 'Choose stations from this event.', {
        stationIds: 'Choose stations from this event.',
      });
  }
  if (input.gearItemIds.length > 0) {
    const found = await db
      .select({ id: gearItems.id })
      .from(gearItems)
      .where(and(eq(gearItems.userId, userId), inArray(gearItems.id, input.gearItemIds)));
    if (found.length !== new Set(input.gearItemIds).size)
      throw new AppError(400, 'VALIDATION_ERROR', 'Choose gear from your own list.', {
        gearItemIds: 'Choose gear from your own list.',
      });
  }
}

/** Requests to work events (FR-10). */
export const requestRoutes: FastifyPluginAsyncZod<RouteDeps> = async (
  app,
  { db, config, sendEmail },
) => {
  async function context(actor: Actor, eventId: string, write = false) {
    const event = await loadEvent(db, actor, eventId, { write });
    const window = requestWindow(event, await eventStart(db, event));
    return { event, window, existing: await findRequest(db, event.id, actor.userId) };
  }

  app.get(
    '/events/:id/my-request',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['requests'],
        summary: 'Your request for this event, and whether you can make or change one (FR-10)',
        params: eventParams,
        response: { 200: responseSchema, ...errors },
      },
    },
    async (request) => {
      const actor = requireActor(request);
      requireOperator(actor);
      const { window, existing } = await context(actor, request.params.id);
      return { request: existing ? await describeRequest(db, existing) : null, window };
    },
  );

  app.put(
    '/events/:id/my-request',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['requests'],
        summary: 'Make or change your request to work this event (FR-10.1–10.7)',
        params: eventParams,
        body: eventRequestSchema,
        response: { 200: responseSchema, ...errors },
      },
    },
    async (request) => {
      const actor = requireActor(request);
      requireOperator(actor);
      const { event, window, existing } = await context(actor, request.params.id, true);
      // A withdrawn request counts as new when it's sent again (FR-10.7).
      const isNew = !existing || existing.status === 'withdrawn';
      if (isNew ? !window.canCreate : !window.canChange) throw closed(window.reason);

      const input = request.body;
      await checkChoices(db, event, actor.userId, input);
      // Not available: no stations, gear or time window to record.
      const declined = input.availability === 'not_available';
      const values = {
        availability: input.availability,
        anyStation: !declined && input.anyStation,
        availableFrom:
          declined || !input.availableFrom ? null : zonedToUtc(input.availableFrom, event.timeZone),
        availableUntil:
          declined || !input.availableUntil
            ? null
            : zonedToUtc(input.availableUntil, event.timeZone),
        notes: input.notes,
        ...(isNew ? { status: 'pending' as const } : {}),
      };

      const id = await db.transaction(async (tx) => {
        let requestId: string;
        if (existing) {
          await tx.update(eventRequests).set(values).where(eq(eventRequests.id, existing.id));
          requestId = existing.id;
          await tx.delete(requestStations).where(eq(requestStations.requestId, requestId));
          await tx.delete(requestGear).where(eq(requestGear.requestId, requestId));
        } else {
          const [row] = await tx
            .insert(eventRequests)
            .values({ ...values, eventId: event.id, userId: actor.userId })
            .returning({ id: eventRequests.id });
          requestId = row!.id;
        }
        if (!declined && input.stationIds.length > 0)
          await tx
            .insert(requestStations)
            .values(input.stationIds.map((stationId, rank) => ({ requestId, stationId, rank })));
        if (!declined && input.gearItemIds.length > 0)
          await tx
            .insert(requestGear)
            .values(
              [...new Set(input.gearItemIds)].map((gearItemId) => ({ requestId, gearItemId })),
            );
        return requestId;
      });

      const saved = (await findRequest(db, event.id, actor.userId))!;
      if (saved.id !== id) throw new Error('Request was not saved.');
      return { request: await describeRequest(db, saved), window };
    },
  );

  app.delete(
    '/events/:id/my-request',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['requests'],
        summary: 'Withdraw your request to work this event (FR-10.6)',
        params: eventParams,
        response: { 200: responseSchema, ...errors },
      },
    },
    async (request) => {
      const actor = requireActor(request);
      requireOperator(actor);
      const { event, window, existing } = await context(actor, request.params.id, true);
      if (!existing || existing.status === 'withdrawn')
        throw new AppError(404, 'NOT_FOUND', 'You have no request for this event.');
      if (!window.canChange) throw closed(window.reason);
      // Withdrawing frees any stations they were assigned to; the Coordinators are told.
      const { withdrawn, removed } = await db.transaction(async (tx) => {
        const removed = await tx
          .delete(assignments)
          .where(and(eq(assignments.eventId, event.id), eq(assignments.userId, actor.userId)))
          .returning({ stationId: assignments.stationId });
        const [withdrawn] = await tx
          .update(eventRequests)
          .set({ status: 'withdrawn' })
          .where(eq(eventRequests.id, existing.id))
          .returning();
        return { withdrawn: withdrawn!, removed };
      });
      if (removed.length > 0) {
        const freed = await db
          .select({ number: stations.number, name: stations.name })
          .from(stations)
          .where(
            inArray(
              stations.id,
              removed.map((r) => r.stationId),
            ),
          );
        const operator = actor.callsign ? `${actor.fullName} (${actor.callsign})` : actor.fullName;
        for (const to of await coordinatorEmails(db, event.id))
          await sendEmail({
            to,
            ...withdrawnEmail({
              eventName: event.name,
              operator,
              stations: freed.map((f) => `${String(f.number).padStart(2, '0')} ${f.name}`),
              url: new URL(`/events/${event.id}/coverage`, config.APP_URL).toString(),
            }),
          });
      }
      return { request: await describeRequest(db, withdrawn), window };
    },
  );

  app.get(
    '/requests/mine',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['requests'],
        summary: 'All your requests, current and past, with their status (FR-10.8)',
        response: {
          200: z.object({
            requests: z.array(
              z.object({
                id: z.string(),
                eventId: z.string(),
                eventName: z.string(),
                startDate: z.string(),
                endDate: z.string(),
                timeZone: z.string(),
                eventStatus: z.enum(EVENT_STATUSES),
                availability: z.enum(AVAILABILITIES),
                status: z.enum(REQUEST_STATUSES),
                stations: z.array(z.object({ number: z.number(), name: z.string() })),
                anyStation: z.boolean(),
                updatedAt: z.string(),
              }),
            ),
          }),
        },
      },
    },
    async (request) => {
      const actor = requireActor(request);
      const rows = await db
        .select({
          id: eventRequests.id,
          eventId: events.id,
          eventName: events.name,
          startDate: events.startDate,
          endDate: events.endDate,
          timeZone: events.timeZone,
          eventStatus: events.status,
          availability: eventRequests.availability,
          status: eventRequests.status,
          anyStation: eventRequests.anyStation,
          updatedAt: eventRequests.updatedAt,
        })
        .from(eventRequests)
        .innerJoin(events, eq(events.id, eventRequests.eventId))
        // FR-15.4: archived events leave everyday lists.
        .where(and(eq(eventRequests.userId, actor.userId), isNull(events.archivedAt)))
        .orderBy(desc(events.startDate));
      const chosen = rows.length
        ? await db
            .select({
              requestId: requestStations.requestId,
              number: stations.number,
              name: stations.name,
            })
            .from(requestStations)
            .innerJoin(stations, eq(stations.id, requestStations.stationId))
            .where(
              inArray(
                requestStations.requestId,
                rows.map((r) => r.id),
              ),
            )
            .orderBy(asc(requestStations.rank))
        : [];
      return {
        requests: rows.map((row) => ({
          ...row,
          updatedAt: row.updatedAt.toISOString(),
          stations: chosen
            .filter((c) => c.requestId === row.id)
            .map(({ number, name }) => ({ number, name })),
        })),
      };
    },
  );
};
