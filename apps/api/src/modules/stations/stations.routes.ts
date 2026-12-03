import { GEAR_ICON_NAMES, stationSchema, zonedToUtc, type Station } from '@raceorg/shared';
import { and, asc, eq, inArray, ne } from 'drizzle-orm';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { requireActor } from '../../auth/auth.hooks.ts';
import type { Database } from '../../db/client.ts';
import { gearCategories, stationGear, stations, type Race } from '../../db/schema/index.ts';
import type { RouteDeps } from '../../lib/deps.ts';
import { AppError, errorResponseSchema, notFound } from '../../lib/errors.ts';
import { knownIcon } from '../gear/gear.service.ts';
import { loadManagedRace, loadRace } from '../races/races.service.ts';

type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0];

const stationResponseSchema = z.object({
  id: z.string(),
  number: z.number(),
  name: z.string(),
  location: z.string().nullable(),
  latitude: z.number().nullable(),
  longitude: z.number().nullable(),
  opensAt: z.string(),
  closesAt: z.string(),
  slots: z.number(),
  notes: z.string().nullable(),
  isNetControl: z.boolean(),
  requiredGear: z.array(
    z.object({
      categoryId: z.string(),
      categoryName: z.string(),
      icon: z.enum(GEAR_ICON_NAMES).nullable(),
      quantity: z.number(),
      notes: z.string().nullable(),
    }),
  ),
});

const errors = {
  400: errorResponseSchema,
  403: errorResponseSchema,
  404: errorResponseSchema,
  409: errorResponseSchema,
};
const raceParams = z.object({ id: z.uuid() });
const stationParams = z.object({ id: z.uuid(), stationId: z.uuid() });
type StationInput = z.output<typeof stationSchema>;

/** A race's stations with their required gear, in station-number order (FR-5, FR-6.3). */
export async function listStations(db: Database, raceId: string): Promise<Station[]> {
  const rows = await db
    .select()
    .from(stations)
    .where(eq(stations.raceId, raceId))
    .orderBy(asc(stations.number));
  const gear = rows.length
    ? await db
        .select({
          stationId: stationGear.stationId,
          categoryId: stationGear.categoryId,
          categoryName: gearCategories.name,
          icon: gearCategories.icon,
          quantity: stationGear.quantity,
          notes: stationGear.notes,
        })
        .from(stationGear)
        .innerJoin(gearCategories, eq(gearCategories.id, stationGear.categoryId))
        .where(
          inArray(
            stationGear.stationId,
            rows.map((r) => r.id),
          ),
        )
        .orderBy(asc(stationGear.sortOrder))
    : [];
  return rows.map((row) => ({
    id: row.id,
    number: row.number,
    name: row.name,
    location: row.location,
    latitude: row.latitude,
    longitude: row.longitude,
    opensAt: row.opensAt.toISOString(),
    closesAt: row.closesAt.toISOString(),
    slots: row.slots,
    notes: row.notes,
    isNetControl: row.isNetControl,
    requiredGear: gear
      .filter((g) => g.stationId === row.id)
      .map(({ stationId: _, icon, ...item }) => ({ ...item, icon: knownIcon(icon) })),
  }));
}

const fieldError = (status: number, code: string, field: string, message: string) =>
  new AppError(status, code, message, { [field]: message });

/** Checks the rules the schema can't: unique number (FR-5.7) and known gear categories. */
async function checkStation(db: Database, raceId: string, input: StationInput, stationId?: string) {
  const [taken] = await db
    .select({ id: stations.id })
    .from(stations)
    .where(
      and(
        eq(stations.raceId, raceId),
        eq(stations.number, input.number),
        stationId ? ne(stations.id, stationId) : undefined,
      ),
    );
  if (taken)
    throw fieldError(
      409,
      'NUMBER_TAKEN',
      'number',
      'Another station in this race has that number.',
    );

  const categoryIds = [...new Set(input.requiredGear.map((g) => g.categoryId))];
  if (categoryIds.length > 0) {
    const known = await db
      .select({ id: gearCategories.id })
      .from(gearCategories)
      .where(inArray(gearCategories.id, categoryIds));
    if (known.length !== categoryIds.length)
      throw fieldError(
        400,
        'VALIDATION_ERROR',
        'requiredGear',
        'Choose gear categories from the list.',
      );
  }
}

/** Station columns, with the race-local times converted to UTC (TR-4.3). */
function columns(race: Race, input: StationInput) {
  const { requiredGear: _, opensAt, closesAt, ...rest } = input;
  return {
    ...rest,
    opensAt: zonedToUtc(opensAt, race.timeZone),
    closesAt: zonedToUtc(closesAt, race.timeZone),
  };
}

/** Net Control moves to the station being saved: only one per race. */
async function clearNetControl(tx: Transaction, raceId: string, exceptId?: string) {
  await tx
    .update(stations)
    .set({ isNetControl: false })
    .where(
      and(
        eq(stations.raceId, raceId),
        eq(stations.isNetControl, true),
        exceptId ? ne(stations.id, exceptId) : undefined,
      ),
    );
}

function gearRows(stationId: string, input: StationInput) {
  return input.requiredGear.map((g, sortOrder) => ({ ...g, stationId, sortOrder }));
}

/** Stations (FR-5) and their required gear (FR-6.1–6.3). */
export const stationRoutes: FastifyPluginAsyncZod<RouteDeps> = async (app, { db }) => {
  app.get(
    '/:id/stations',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['stations'],
        summary: 'A race’s stations and their required gear (FR-5, FR-6.3)',
        params: raceParams,
        response: { 200: z.object({ stations: z.array(stationResponseSchema) }), ...errors },
      },
    },
    async (request) => {
      const race = await loadRace(db, requireActor(request), request.params.id);
      return { stations: await listStations(db, race.id) };
    },
  );

  app.post(
    '/:id/stations',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['stations'],
        summary: 'Add a station (FR-5.1)',
        params: raceParams,
        body: stationSchema,
        response: { 201: z.object({ id: z.string() }), ...errors },
      },
    },
    async (request, reply) => {
      const race = await loadManagedRace(db, requireActor(request), request.params.id);
      await checkStation(db, race.id, request.body);
      const id = await db.transaction(async (tx) => {
        if (request.body.isNetControl) await clearNetControl(tx, race.id);
        const [station] = await tx
          .insert(stations)
          .values({ ...columns(race, request.body), raceId: race.id })
          .returning({ id: stations.id });
        const gear = gearRows(station!.id, request.body);
        if (gear.length > 0) await tx.insert(stationGear).values(gear);
        return station!.id;
      });
      return reply.status(201).send({ id });
    },
  );

  app.put(
    '/:id/stations/:stationId',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['stations'],
        summary: 'Change a station and its required gear (FR-5.1, FR-6.1)',
        params: stationParams,
        body: stationSchema,
        response: { 200: z.object({ ok: z.literal(true) }), ...errors },
      },
    },
    async (request) => {
      const race = await loadManagedRace(db, requireActor(request), request.params.id);
      const { stationId } = request.params;
      await checkStation(db, race.id, request.body, stationId);
      await db.transaction(async (tx) => {
        if (request.body.isNetControl) await clearNetControl(tx, race.id, stationId);
        const updated = await tx
          .update(stations)
          .set(columns(race, request.body))
          .where(and(eq(stations.id, stationId), eq(stations.raceId, race.id)))
          .returning({ id: stations.id });
        if (updated.length === 0) throw notFound('Station not found.');
        await tx.delete(stationGear).where(eq(stationGear.stationId, stationId));
        const gear = gearRows(stationId, request.body);
        if (gear.length > 0) await tx.insert(stationGear).values(gear);
      });
      return { ok: true as const };
    },
  );

  app.delete(
    '/:id/stations/:stationId',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['stations'],
        summary: 'Remove a station (FR-5.1)',
        params: stationParams,
        response: { 200: z.object({ ok: z.literal(true) }), ...errors },
      },
    },
    async (request) => {
      const race = await loadManagedRace(db, requireActor(request), request.params.id);
      const removed = await db
        .delete(stations)
        .where(and(eq(stations.id, request.params.stationId), eq(stations.raceId, race.id)))
        .returning({ id: stations.id });
      if (removed.length === 0) throw notFound('Station not found.');
      return { ok: true as const };
    },
  );
};
