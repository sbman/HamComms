import {
  AVAILABILITIES,
  GEAR_ICON_NAMES,
  RACE_STATUSES,
  raceRequestSchema,
  REQUEST_STATUSES,
  zonedToUtc,
} from '@raceorg/shared';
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
  raceRequests,
  races,
  requestGear,
  requestStations,
  stations,
  type Race,
} from '../../db/schema/index.ts';
import type { RouteDeps } from '../../lib/deps.ts';
import { AppError, errorResponseSchema, forbidden } from '../../lib/errors.ts';
import { withdrawnEmail } from '../../email/templates/staffing-emails.ts';
import { loadRace } from '../races/races.service.ts';
import { coordinatorEmails } from '../staffing/staffing.service.ts';
import { describeRequest, findRequest, raceStart, requestWindow } from './requests.service.ts';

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
const raceParams = z.object({ id: z.uuid() });

type RequestInput = z.output<typeof raceRequestSchema>;

const closed = (reason: string | null) =>
  new AppError(409, 'REQUESTS_CLOSED', reason ?? 'Requests are closed for this race.');

/** Only operators work races (FR-1.8); Race Organizers don't make requests. */
function requireOperator(actor: Actor) {
  if (!can.requestToWork(actor)) throw forbidden('Race Organizers don’t request to work races.');
}

/** Stations must belong to the race; gear must belong to the operator. */
async function checkChoices(db: Database, race: Race, userId: string, input: RequestInput) {
  if (input.stationIds.length > 0) {
    const found = await db
      .select({ id: stations.id })
      .from(stations)
      .where(and(eq(stations.raceId, race.id), inArray(stations.id, input.stationIds)));
    if (found.length !== input.stationIds.length)
      throw new AppError(400, 'VALIDATION_ERROR', 'Choose stations from this race.', {
        stationIds: 'Choose stations from this race.',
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

/** Requests to work races (FR-10). */
export const requestRoutes: FastifyPluginAsyncZod<RouteDeps> = async (
  app,
  { db, config, sendEmail },
) => {
  async function context(actor: Actor, raceId: string, write = false) {
    const race = await loadRace(db, actor, raceId, { write });
    const window = requestWindow(race, await raceStart(db, race));
    return { race, window, existing: await findRequest(db, race.id, actor.userId) };
  }

  app.get(
    '/races/:id/my-request',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['requests'],
        summary: 'Your request for this race, and whether you can make or change one (FR-10)',
        params: raceParams,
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
    '/races/:id/my-request',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['requests'],
        summary: 'Make or change your request to work this race (FR-10.1–10.7)',
        params: raceParams,
        body: raceRequestSchema,
        response: { 200: responseSchema, ...errors },
      },
    },
    async (request) => {
      const actor = requireActor(request);
      requireOperator(actor);
      const { race, window, existing } = await context(actor, request.params.id, true);
      // A withdrawn request counts as new when it's sent again (FR-10.7).
      const isNew = !existing || existing.status === 'withdrawn';
      if (isNew ? !window.canCreate : !window.canChange) throw closed(window.reason);

      const input = request.body;
      await checkChoices(db, race, actor.userId, input);
      // Not available: no stations, gear or time window to record.
      const declined = input.availability === 'not_available';
      const values = {
        availability: input.availability,
        anyStation: !declined && input.anyStation,
        availableFrom:
          declined || !input.availableFrom ? null : zonedToUtc(input.availableFrom, race.timeZone),
        availableUntil:
          declined || !input.availableUntil
            ? null
            : zonedToUtc(input.availableUntil, race.timeZone),
        notes: input.notes,
        ...(isNew ? { status: 'pending' as const } : {}),
      };

      const id = await db.transaction(async (tx) => {
        let requestId: string;
        if (existing) {
          await tx.update(raceRequests).set(values).where(eq(raceRequests.id, existing.id));
          requestId = existing.id;
          await tx.delete(requestStations).where(eq(requestStations.requestId, requestId));
          await tx.delete(requestGear).where(eq(requestGear.requestId, requestId));
        } else {
          const [row] = await tx
            .insert(raceRequests)
            .values({ ...values, raceId: race.id, userId: actor.userId })
            .returning({ id: raceRequests.id });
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

      const saved = (await findRequest(db, race.id, actor.userId))!;
      if (saved.id !== id) throw new Error('Request was not saved.');
      return { request: await describeRequest(db, saved), window };
    },
  );

  app.delete(
    '/races/:id/my-request',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['requests'],
        summary: 'Withdraw your request to work this race (FR-10.6)',
        params: raceParams,
        response: { 200: responseSchema, ...errors },
      },
    },
    async (request) => {
      const actor = requireActor(request);
      requireOperator(actor);
      const { race, window, existing } = await context(actor, request.params.id, true);
      if (!existing || existing.status === 'withdrawn')
        throw new AppError(404, 'NOT_FOUND', 'You have no request for this race.');
      if (!window.canChange) throw closed(window.reason);
      // Withdrawing frees any stations they were assigned to; the Coordinators are told.
      const { withdrawn, removed } = await db.transaction(async (tx) => {
        const removed = await tx
          .delete(assignments)
          .where(and(eq(assignments.raceId, race.id), eq(assignments.userId, actor.userId)))
          .returning({ stationId: assignments.stationId });
        const [withdrawn] = await tx
          .update(raceRequests)
          .set({ status: 'withdrawn' })
          .where(eq(raceRequests.id, existing.id))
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
        for (const to of await coordinatorEmails(db, race.id))
          await sendEmail({
            to,
            ...withdrawnEmail({
              raceName: race.name,
              operator,
              stations: freed.map((f) => `${String(f.number).padStart(2, '0')} ${f.name}`),
              url: new URL(`/races/${race.id}/coverage`, config.APP_URL).toString(),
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
                raceId: z.string(),
                raceName: z.string(),
                startDate: z.string(),
                endDate: z.string(),
                timeZone: z.string(),
                raceStatus: z.enum(RACE_STATUSES),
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
          id: raceRequests.id,
          raceId: races.id,
          raceName: races.name,
          startDate: races.startDate,
          endDate: races.endDate,
          timeZone: races.timeZone,
          raceStatus: races.status,
          availability: raceRequests.availability,
          status: raceRequests.status,
          anyStation: raceRequests.anyStation,
          updatedAt: raceRequests.updatedAt,
        })
        .from(raceRequests)
        .innerJoin(races, eq(races.id, raceRequests.raceId))
        // FR-15.4: archived races leave everyday lists.
        .where(and(eq(raceRequests.userId, actor.userId), isNull(races.archivedAt)))
        .orderBy(desc(races.startDate));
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
