import { GEAR_ICON_NAMES, stationSchema, zonedToUtc, type Station } from '@hamcomms/shared';
import { and, asc, eq, inArray, ne } from 'drizzle-orm';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { requireActor } from '../../auth/auth.hooks.ts';
import type { Database } from '../../db/client.ts';
import {
  assignments,
  gearCategories,
  stationGear,
  stations,
  type Event,
  type StationRow,
  users,
} from '../../db/schema/index.ts';
import {
  eventUpdateEmail,
  stationHours,
  unassignedEmail,
} from '../../email/templates/staffing-emails.ts';
import { diff, recordAudit } from '../../lib/audit.ts';
import type { RouteDeps } from '../../lib/deps.ts';
import { AppError, errorResponseSchema, notFound } from '../../lib/errors.ts';
import { knownIcon } from '../gear/gear.service.ts';
import { loadManagedEvent, loadEvent } from '../events/events.service.ts';
import {
  assignedPeople,
  intersect,
  lockStation,
  maxConcurrent,
  syncRequestStatus,
} from '../staffing/staffing.service.ts';

type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0];

export const stationResponseSchema = z.object({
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
  isMobile: z.boolean(),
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
const eventParams = z.object({ id: z.uuid() });
const stationParams = z.object({ id: z.uuid(), stationId: z.uuid() });
type StationInput = z.output<typeof stationSchema>;

/** An event's stations with their required gear, in station-number order (FR-5, FR-6.3). */
export async function listStations(db: Database, eventId: string): Promise<Station[]> {
  const rows = await db
    .select()
    .from(stations)
    .where(eq(stations.eventId, eventId))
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
    isMobile: row.isMobile,
    requiredGear: gear
      .filter((g) => g.stationId === row.id)
      .map(({ stationId: _, icon, ...item }) => ({ ...item, icon: knownIcon(icon) })),
  }));
}

const fieldError = (status: number, code: string, field: string, message: string) =>
  new AppError(status, code, message, { [field]: message });

/** Checks the rules the schema can't: unique number (FR-5.7) and known gear categories. */
async function checkStation(
  db: Database,
  eventId: string,
  input: StationInput,
  stationId?: string,
) {
  const [taken] = await db
    .select({ id: stations.id })
    .from(stations)
    .where(
      and(
        eq(stations.eventId, eventId),
        eq(stations.number, input.number),
        stationId ? ne(stations.id, stationId) : undefined,
      ),
    );
  if (taken)
    throw fieldError(
      409,
      'NUMBER_TAKEN',
      'number',
      'Another station in this event has that number.',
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

/** Station columns, with the event-local times converted to UTC (TR-4.3). */
function columns(event: Event, input: StationInput) {
  const { requiredGear: _, opensAt, closesAt, ...rest } = input;
  return {
    ...rest,
    opensAt: zonedToUtc(opensAt, event.timeZone),
    closesAt: zonedToUtc(closesAt, event.timeZone),
  };
}

/** Net Control moves to the station being saved: only one per event. */
async function clearNetControl(tx: Transaction, eventId: string, exceptId?: string) {
  await tx
    .update(stations)
    .set({ isNetControl: false })
    .where(
      and(
        eq(stations.eventId, eventId),
        eq(stations.isNetControl, true),
        exceptId ? ne(stations.id, exceptId) : undefined,
      ),
    );
}

function gearRows(stationId: string, input: StationInput) {
  return input.requiredGear.map((g, sortOrder) => ({ ...g, stationId, sortOrder }));
}

/** Stations (FR-5) and their required gear (FR-6.1–6.3). */
/** What changed about a station, in words, for the operators assigned to it (FR-11.6). */
function stationChanges(before: StationRow, after: StationRow, timeZone: string): string[] {
  const label = `${String(after.number).padStart(2, '0')} ${after.name}`;
  const changes: string[] = [];
  if (before.name !== after.name || before.number !== after.number)
    changes.push(
      `Station ${String(before.number).padStart(2, '0')} ${before.name} is now ${label}.`,
    );
  if (
    before.opensAt.getTime() !== after.opensAt.getTime() ||
    before.closesAt.getTime() !== after.closesAt.getTime()
  )
    changes.push(
      `${label} hours are now ${stationHours(after.opensAt, after.closesAt, timeZone)}.`,
    );
  if (
    before.location !== after.location ||
    before.latitude !== after.latitude ||
    before.longitude !== after.longitude
  )
    changes.push(`${label} location is now ${after.location ?? 'not given'}.`);
  return changes;
}

export const stationRoutes: FastifyPluginAsyncZod<RouteDeps> = async (
  app,
  { db, config, sendEmail },
) => {
  const eventUrl = (event: Event) => new URL(`/events/${event.id}`, config.APP_URL).toString();

  app.get(
    '/:id/stations',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['stations'],
        summary: 'An event’s stations and their required gear (FR-5, FR-6.3)',
        params: eventParams,
        response: { 200: z.object({ stations: z.array(stationResponseSchema) }), ...errors },
      },
    },
    async (request) => {
      const event = await loadEvent(db, requireActor(request), request.params.id);
      return { stations: await listStations(db, event.id) };
    },
  );

  app.post(
    '/:id/stations',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['stations'],
        summary: 'Add a station (FR-5.1)',
        params: eventParams,
        body: stationSchema,
        response: { 201: z.object({ id: z.string() }), ...errors },
      },
    },
    async (request, reply) => {
      const actor = requireActor(request);
      const event = await loadManagedEvent(db, actor, request.params.id);
      await checkStation(db, event.id, request.body);
      const id = await db.transaction(async (tx) => {
        if (request.body.isNetControl) await clearNetControl(tx, event.id);
        const [station] = await tx
          .insert(stations)
          .values({ ...columns(event, request.body), eventId: event.id })
          .returning({ id: stations.id });
        const gear = gearRows(station!.id, request.body);
        if (gear.length > 0) await tx.insert(stationGear).values(gear);
        await recordAudit(tx, actor, {
          action: 'create',
          entityType: 'station',
          eventId: event.id,
          entityId: station!.id,
          label: `${event.name}: ${String(request.body.number).padStart(2, '0')} ${request.body.name}`,
        });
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
      const actor = requireActor(request);
      const event = await loadManagedEvent(db, actor, request.params.id);
      const { stationId } = request.params;
      await checkStation(db, event.id, request.body, stationId);
      const { before, after, dropped } = await db.transaction(async (tx) => {
        const before = await lockStation(tx, event.id, stationId);
        if (!before) throw notFound('Station not found.');
        const values = columns(event, request.body);
        const window = { start: values.opensAt, end: values.closesAt };
        // Shifts follow the new hours: whole-window shifts stay whole, others are cut to fit.
        const shifts = await tx
          .select({
            id: assignments.id,
            userId: assignments.userId,
            email: users.email,
            start: assignments.startsAt,
            end: assignments.endsAt,
          })
          .from(assignments)
          // Left join: helpers who aren't on HamComms have shifts too (FR-11.10).
          .leftJoin(users, eq(users.id, assignments.userId))
          .where(eq(assignments.stationId, stationId));
        const adjusted = shifts.map((shift) => {
          const whole =
            shift.start.getTime() === before.opensAt.getTime() &&
            shift.end.getTime() === before.closesAt.getTime();
          return { ...shift, next: whole ? window : intersect(shift, window) };
        });
        const kept = adjusted.filter((a) => a.next !== null);
        const most = maxConcurrent(kept.map((a) => a.next!));
        // FR-11.15: a station may be overstaffed by assigning, but its slots can't be
        // lowered below those on duty; other changes to it save as usual.
        if (request.body.slots < most && request.body.slots < before.slots)
          throw fieldError(
            409,
            'SLOTS_BELOW_ASSIGNED',
            'slots',
            `${most} operators are on duty here at once. Remove some or change their hours before reducing the slots.`,
          );
        if (request.body.isNetControl) await clearNetControl(tx, event.id, stationId);
        const [after] = await tx
          .update(stations)
          .set(values)
          .where(eq(stations.id, stationId))
          .returning();
        for (const a of kept)
          if (
            a.next!.start.getTime() !== a.start.getTime() ||
            a.next!.end.getTime() !== a.end.getTime()
          )
            await tx
              .update(assignments)
              .set({ startsAt: a.next!.start, endsAt: a.next!.end })
              .where(eq(assignments.id, a.id));
        const dropped = adjusted.filter((a) => a.next === null);
        for (const a of dropped) {
          await tx.delete(assignments).where(eq(assignments.id, a.id));
          if (a.userId) await syncRequestStatus(tx, event.id, a.userId);
        }
        await tx.delete(stationGear).where(eq(stationGear.stationId, stationId));
        const gear = gearRows(stationId, request.body);
        if (gear.length > 0) await tx.insert(stationGear).values(gear);
        await recordAudit(tx, actor, {
          action: 'update',
          entityType: 'station',
          eventId: event.id,
          entityId: stationId,
          label: `${event.name}: ${String(after!.number).padStart(2, '0')} ${after!.name}`,
          changes: {
            ...diff(before, after!, [
              'number',
              'name',
              'location',
              'latitude',
              'longitude',
              'opensAt',
              'closesAt',
              'slots',
              'notes',
              'isNetControl',
              'isMobile',
            ]),
            ...(dropped.length > 0 && { shiftsRemoved: dropped.length }),
          },
        });
        return { before, after: after!, dropped };
      });
      // FR-11.6: tell the operators assigned here what changed.
      const changes = stationChanges(before, after, event.timeZone);
      if (changes.length > 0)
        for (const person of await assignedPeople(db, event.id, stationId))
          await sendEmail({
            to: person.email,
            ...eventUpdateEmail({ eventName: event.name, url: eventUrl(event), changes }),
          });
      for (const a of dropped)
        if (a.email)
          await sendEmail({
            to: a.email,
            ...unassignedEmail({
              eventName: event.name,
              timeZone: event.timeZone,
              url: eventUrl(event),
              station: { ...after, opensAt: a.start, closesAt: a.end },
              reason: 'The station’s new hours no longer include your shift.',
            }),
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
      const actor = requireActor(request);
      const event = await loadManagedEvent(db, actor, request.params.id);
      const { station, people } = await db.transaction(async (tx) => {
        const station = await lockStation(tx, event.id, request.params.stationId);
        if (!station) throw notFound('Station not found.');
        const people = await assignedPeople(tx, event.id, station.id);
        // Assignments go with the station (cascade); their requests return to Pending.
        await tx.delete(stations).where(eq(stations.id, station.id));
        for (const person of people) await syncRequestStatus(tx, event.id, person.id);
        await recordAudit(tx, actor, {
          action: 'delete',
          entityType: 'station',
          eventId: event.id,
          entityId: station.id,
          label: `${event.name}: ${String(station.number).padStart(2, '0')} ${station.name}`,
        });
        return { station, people };
      });
      for (const person of people)
        await sendEmail({
          to: person.email,
          ...unassignedEmail({
            eventName: event.name,
            timeZone: event.timeZone,
            url: eventUrl(event),
            station: station,
            reason: 'The station was removed from the event.',
          }),
        });
      return { ok: true as const };
    },
  );
};
