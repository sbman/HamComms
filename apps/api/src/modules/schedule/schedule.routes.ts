import type { RaceSchedule } from '@raceorg/shared';
import { GEAR_ICON_NAMES, RACE_STATUSES, utcToZoned } from '@raceorg/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { requireActor } from '../../auth/auth.hooks.ts';
import { can, type Actor } from '../../auth/permissions.ts';
import type { Database } from '../../db/client.ts';
import type { Race } from '../../db/schema/index.ts';
import type { RouteDeps } from '../../lib/deps.ts';
import { errorResponseSchema, forbidden } from '../../lib/errors.ts';
import { frequencyResponseSchema, listFrequencies } from '../frequencies/frequencies.routes.ts';
import { loadRace, raceDetail } from '../races/races.service.ts';
import { loadStaffing } from '../staffing/staffing.service.ts';
import { toCsv } from './csv.ts';

const errors = { 403: errorResponseSchema, 404: errorResponseSchema };

const scheduleSchema = z.object({
  race: z.object({
    id: z.string(),
    name: z.string(),
    startDate: z.string(),
    endDate: z.string(),
    timeZone: z.string(),
    venue: z.string().nullable(),
    trackingSystem: z.string().nullable(),
    status: z.enum(RACE_STATUSES),
  }),
  contacts: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      phone: z.string().nullable(),
      email: z.string().nullable(),
      notes: z.string().nullable(),
    }),
  ),
  coordinators: z.array(
    z.object({
      id: z.string(),
      fullName: z.string(),
      callsign: z.string().nullable(),
      email: z.string().optional(),
      mobilePhone: z.string().nullable().optional(),
    }),
  ),
  frequencies: z.array(frequencyResponseSchema),
  stations: z.array(
    z.object({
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
      operators: z.array(
        z.object({
          userId: z.string(),
          fullName: z.string(),
          callsign: z.string().nullable(),
          phone: z.string().nullable(),
          email: z.string().nullable(),
          startsAt: z.string(),
          endsAt: z.string(),
        }),
      ),
      gear: z
        .array(
          z.object({
            categoryId: z.string(),
            categoryName: z.string(),
            icon: z.enum(GEAR_ICON_NAMES).nullable(),
            required: z.number(),
            offered: z.number(),
          }),
        )
        .nullable(),
    }),
  ),
  generatedAt: z.string(),
});
const raceParams = z.object({ id: z.uuid() });

/** FR-12.5: race managers, the race's assigned operators and its Race Organizers. */
async function loadScheduleRace(db: Database, actor: Actor, raceId: string) {
  const race = await loadRace(db, actor, raceId);
  if (!can.viewTeam(actor, race.id)) throw forbidden('Only the race team can see its schedule.');
  return race;
}

/** The schedule, with contact details as the viewer may see them (FR-12.1–12.3, FR-12.7). */
export async function buildSchedule(db: Database, actor: Actor, race: Race): Promise<RaceSchedule> {
  const detail = await raceDetail(db, actor, race);
  const staffing = await loadStaffing(db, actor, race);
  return {
    race: {
      id: race.id,
      name: race.name,
      startDate: race.startDate,
      endDate: race.endDate,
      timeZone: race.timeZone,
      venue: race.venue,
      trackingSystem: race.trackingSystem,
      status: race.status,
    },
    contacts: detail.contacts.map(({ userId: _, ...c }) => c),
    coordinators: detail.coordinators,
    frequencies: await listFrequencies(db, race.id),
    stations: staffing.stations.map((s) => ({
      id: s.id,
      number: s.number,
      name: s.name,
      location: s.location,
      latitude: s.latitude,
      longitude: s.longitude,
      opensAt: s.opensAt,
      closesAt: s.closesAt,
      slots: s.slots,
      notes: s.notes,
      isNetControl: s.isNetControl,
      operators: s.assignments.map(({ id: _, ...m }) => m),
      gear: staffing.canManage ? s.gearCoverage : null,
    })),
    generatedAt: new Date().toISOString(),
  };
}

const local = (iso: string, timeZone: string) => utcToZoned(iso, timeZone).replace('T', ' ');

/** "ridgeline-100k" for file names. */
const slug = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'race';

/** Race schedules: view, print and export (FR-12). */
export const scheduleRoutes: FastifyPluginAsyncZod<RouteDeps> = async (app, { db }) => {
  app.get(
    '/races/:id/schedule',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['schedule'],
        summary: 'The race schedule, with contacts as the viewer may see them (FR-12.1–12.5)',
        params: raceParams,
        response: { 200: scheduleSchema, ...errors },
      },
    },
    async (request) => {
      const actor = requireActor(request);
      const race = await loadScheduleRace(db, actor, request.params.id);
      return buildSchedule(db, actor, race);
    },
  );

  app.get(
    '/races/:id/schedule.csv',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['schedule'],
        summary: 'The race schedule as CSV, one row per operator shift (FR-12.6, TR-8.3)',
        params: raceParams,
      },
    },
    async (request, reply) => {
      const actor = requireActor(request);
      const race = await loadScheduleRace(db, actor, request.params.id);
      const schedule = await buildSchedule(db, actor, race);
      const tz = race.timeZone;
      const rows: (string | number | null)[][] = [
        [
          'Station',
          'Station name',
          'Location',
          'Station opens',
          'Station closes',
          'Operator',
          'Callsign',
          'Shift start',
          'Shift end',
          'Phone',
          'Email',
        ],
      ];
      for (const s of schedule.stations) {
        const station = [
          String(s.number).padStart(2, '0'),
          s.name,
          s.location,
          local(s.opensAt, tz),
          local(s.closesAt, tz),
        ];
        if (s.operators.length === 0) rows.push([...station, '', '', '', '', '', '']);
        for (const o of s.operators)
          rows.push([
            ...station,
            o.fullName,
            o.callsign,
            local(o.startsAt, tz),
            local(o.endsAt, tz),
            o.phone,
            o.email,
          ]);
      }
      return reply
        .header('content-type', 'text/csv; charset=utf-8')
        .header('content-disposition', `attachment; filename="${slug(race.name)}-schedule.csv"`)
        .header('cache-control', 'no-store')
        .send(toCsv(rows));
    },
  );
};
