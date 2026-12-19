import type { EventSchedule } from '@hamcomms/shared';
import { GEAR_ICON_NAMES, EVENT_STATUSES, utcToZoned } from '@hamcomms/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { requireActor } from '../../auth/auth.hooks.ts';
import { can, type Actor } from '../../auth/permissions.ts';
import type { Database } from '../../db/client.ts';
import type { Event } from '../../db/schema/index.ts';
import type { RouteDeps } from '../../lib/deps.ts';
import { errorResponseSchema, forbidden } from '../../lib/errors.ts';
import { frequencyResponseSchema, listFrequencies } from '../frequencies/frequencies.routes.ts';
import { loadEvent, eventDetail } from '../events/events.service.ts';
import { loadStaffing } from '../staffing/staffing.service.ts';
import { toCsv } from './csv.ts';

const errors = { 403: errorResponseSchema, 404: errorResponseSchema };

const scheduleSchema = z.object({
  event: z.object({
    id: z.string(),
    name: z.string(),
    startDate: z.string(),
    endDate: z.string(),
    timeZone: z.string(),
    venue: z.string().nullable(),
    trackingMethod: z.string().nullable(),
    status: z.enum(EVENT_STATUSES),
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
          userId: z.string().nullable(),
          fullName: z.string(),
          callsign: z.string().nullable(),
          phone: z.string().nullable(),
          email: z.string().nullable(),
          helper: z
            .object({
              id: z.string(),
              notes: z.string().nullable(),
              gear: z.array(z.string()).nullable(),
            })
            .nullable(),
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
const eventParams = z.object({ id: z.uuid() });

/** FR-12.5: event managers, the event's assigned operators and its Event Organizers. */
async function loadScheduleEvent(db: Database, actor: Actor, eventId: string) {
  const event = await loadEvent(db, actor, eventId);
  if (!can.viewTeam(actor, event.id)) throw forbidden('Only the event team can see its schedule.');
  return event;
}

/** The schedule, with contact details as the viewer may see them (FR-12.1–12.3, FR-12.7). */
export async function buildSchedule(
  db: Database,
  actor: Actor,
  event: Event,
): Promise<EventSchedule> {
  const detail = await eventDetail(db, actor, event);
  const staffing = await loadStaffing(db, actor, event);
  return {
    event: {
      id: event.id,
      name: event.name,
      startDate: event.startDate,
      endDate: event.endDate,
      timeZone: event.timeZone,
      venue: event.venue,
      trackingMethod: event.trackingMethod,
      status: event.status,
    },
    contacts: detail.contacts.map(({ userId: _, ...c }) => c),
    coordinators: detail.coordinators,
    frequencies: await listFrequencies(db, event.id),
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
    .replace(/^-|-$/g, '') || 'event';

/** Event schedules: view, print and export (FR-12). */
export const scheduleRoutes: FastifyPluginAsyncZod<RouteDeps> = async (app, { db }) => {
  app.get(
    '/events/:id/schedule',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['schedule'],
        summary: 'The event schedule, with contacts as the viewer may see them (FR-12.1–12.5)',
        params: eventParams,
        response: { 200: scheduleSchema, ...errors },
      },
    },
    async (request) => {
      const actor = requireActor(request);
      const event = await loadScheduleEvent(db, actor, request.params.id);
      return buildSchedule(db, actor, event);
    },
  );

  app.get(
    '/events/:id/schedule.csv',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['schedule'],
        summary: 'The event schedule as CSV, one row per operator shift (FR-12.6, TR-8.3)',
        params: eventParams,
      },
    },
    async (request, reply) => {
      const actor = requireActor(request);
      const event = await loadScheduleEvent(db, actor, request.params.id);
      const schedule = await buildSchedule(db, actor, event);
      const tz = event.timeZone;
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
            o.helper ? `${o.fullName} (not on HamComms)` : o.fullName,
            o.callsign,
            local(o.startsAt, tz),
            local(o.endsAt, tz),
            o.phone,
            o.email,
          ]);
      }
      return reply
        .header('content-type', 'text/csv; charset=utf-8')
        .header('content-disposition', `attachment; filename="${slug(event.name)}-schedule.csv"`)
        .header('cache-control', 'no-store')
        .send(toCsv(rows));
    },
  );
};
