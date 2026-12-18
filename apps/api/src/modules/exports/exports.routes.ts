import { EVENT_STATUS_LABELS, utcToZoned } from '@hamcomms/shared';
import { and, asc, count, eq, exists, inArray, isNull, or, sql, sum } from 'drizzle-orm';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { requireActor } from '../../auth/auth.hooks.ts';
import { assignments, eventRequests, events, stations, users } from '../../db/schema/index.ts';
import { forbidden } from '../../lib/errors.ts';
import type { RouteDeps } from '../../lib/deps.ts';
import { toCsv } from '../schedule/csv.ts';

const yesNo = (v: boolean) => (v ? 'Yes' : 'No');
const date = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : '');

/**
 * CSV exports of operators, events and assignments, archived ones included
 * (FR-16.1): everything for Administrators; the events they administer (and
 * those events' operators) for Event Administrators. `eventId` narrows it to
 * one event.
 */
export const exportRoutes: FastifyPluginAsyncZod<RouteDeps> = async (app, { db }) => {
  app.get(
    '/admin/export/:kind',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['exports'],
        summary:
          'Download operators, events or assignments as CSV, archived records included (FR-16.1, TR-8.3)',
        params: z.object({ kind: z.enum(['operators.csv', 'events.csv', 'assignments.csv']) }),
        querystring: z.object({ eventId: z.uuid().optional() }),
      },
    },
    async (request, reply) => {
      let rows: (string | number | null)[][];
      const { kind } = request.params;
      const actor = requireActor(request);
      const { eventId } = request.query;
      let scope: string[] | null = null;
      if (!actor.isAdmin) {
        if (!actor.isEventAdmin)
          throw forbidden('Only Administrators and Event Administrators can export data.');
        scope = [...actor.ownedEventIds];
      }
      if (eventId) {
        if (scope && !scope.includes(eventId))
          throw forbidden('You can export only the events you administer.');
        scope = [eventId];
      }
      // A scope with no events exports headings only.
      const inScope = (column: Parameters<typeof inArray>[0]) =>
        scope ? (scope.length ? inArray(column, scope) : sql`false`) : undefined;
      if (kind === 'operators.csv') {
        const people = await db
          .select()
          .from(users)
          .where(
            and(
              eq(users.kind, 'operator'),
              isNull(users.closedAt),
              scope
                ? or(
                    exists(
                      db
                        .select({ one: sql`1` })
                        .from(eventRequests)
                        .where(
                          and(eq(eventRequests.userId, users.id), inScope(eventRequests.eventId)),
                        ),
                    ),
                    exists(
                      db
                        .select({ one: sql`1` })
                        .from(assignments)
                        .where(and(eq(assignments.userId, users.id), inScope(assignments.eventId))),
                    ),
                  )
                : undefined,
            ),
          )
          .orderBy(asc(users.fullName));
        rows = [
          [
            'Name',
            'Callsign',
            'Email',
            'Mobile phone',
            'License class',
            'T-shirt size',
            'Shares contact details',
            'Administrator',
            'Event Administrator',
            'Active',
            'Archived',
            'Last sign-in',
            'Joined',
          ],
          ...people.map((u) => [
            u.fullName,
            u.callsign,
            u.email,
            u.mobilePhone,
            u.licenseClass,
            u.tshirtSize,
            yesNo(u.contactSharing),
            yesNo(u.isAdmin),
            yesNo(u.isEventAdmin),
            yesNo(u.deactivatedAt === null),
            yesNo(u.archivedAt !== null),
            date(u.lastLoginAt),
            date(u.createdAt),
          ]),
        ];
      } else if (kind === 'events.csv') {
        const list = await db
          .select({
            event: events,
            stationCount: count(stations.id),
            slots: sum(stations.slots),
          })
          .from(events)
          .leftJoin(stations, eq(stations.eventId, events.id))
          .where(inScope(events.id))
          .groupBy(events.id)
          .orderBy(asc(events.startDate));
        rows = [
          [
            'Event',
            'Start date',
            'End date',
            'Time zone',
            'Venue',
            'Status',
            'Stations',
            'Slots',
            'Archived',
          ],
          ...list.map(({ event: r, stationCount, slots }) => [
            r.name,
            r.startDate,
            r.endDate,
            r.timeZone,
            r.venue,
            EVENT_STATUS_LABELS[r.status],
            stationCount,
            Number(slots ?? 0),
            yesNo(r.archivedAt !== null),
          ]),
        ];
      } else {
        const list = await db
          .select({
            event: events.name,
            eventDate: events.startDate,
            timeZone: events.timeZone,
            eventArchived: events.archivedAt,
            number: stations.number,
            station: stations.name,
            operator: users.fullName,
            callsign: users.callsign,
            startsAt: assignments.startsAt,
            endsAt: assignments.endsAt,
            attendance: assignments.attendance,
          })
          .from(assignments)
          .innerJoin(events, eq(events.id, assignments.eventId))
          .innerJoin(stations, eq(stations.id, assignments.stationId))
          .innerJoin(users, eq(users.id, assignments.userId))
          .where(inScope(assignments.eventId))
          .orderBy(asc(events.startDate), asc(stations.number), asc(assignments.startsAt));
        const local = (d: Date, tz: string) => utcToZoned(d.toISOString(), tz).replace('T', ' ');
        rows = [
          [
            'Event',
            'Event date',
            'Station',
            'Operator',
            'Callsign',
            'Shift start',
            'Shift end',
            'Time zone',
            'Attendance',
            'Event archived',
          ],
          ...list.map((a) => [
            a.event,
            a.eventDate,
            `${String(a.number).padStart(2, '0')} ${a.station}`,
            a.operator,
            a.callsign,
            local(a.startsAt, a.timeZone),
            local(a.endsAt, a.timeZone),
            a.timeZone,
            a.attendance === 'worked' ? 'Worked' : a.attendance === 'no_show' ? 'No-show' : '',
            yesNo(a.eventArchived !== null),
          ]),
        ];
      }
      return reply
        .header('content-type', 'text/csv; charset=utf-8')
        .header('content-disposition', `attachment; filename="hamcomms-${kind}"`)
        .header('cache-control', 'no-store')
        .send(toCsv(rows));
    },
  );
};
