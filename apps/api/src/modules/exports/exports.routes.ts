import { RACE_STATUS_LABELS, utcToZoned } from '@raceorg/shared';
import { asc, count, eq, sum } from 'drizzle-orm';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { assignments, races, stations, users } from '../../db/schema/index.ts';
import type { RouteDeps } from '../../lib/deps.ts';
import { toCsv } from '../schedule/csv.ts';

const yesNo = (v: boolean) => (v ? 'Yes' : 'No');
const date = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : '');

/** CSV exports of operators, races and assignments, archived ones included (FR-16.1). */
export const exportRoutes: FastifyPluginAsyncZod<RouteDeps> = async (app, { db }) => {
  app.get(
    '/admin/export/:kind',
    {
      config: { access: 'admin' },
      schema: {
        tags: ['exports'],
        summary:
          'Download operators, races or assignments as CSV, archived records included (FR-16.1, TR-8.3)',
        params: z.object({ kind: z.enum(['operators.csv', 'races.csv', 'assignments.csv']) }),
      },
    },
    async (request, reply) => {
      let rows: (string | number | null)[][];
      const { kind } = request.params;
      if (kind === 'operators.csv') {
        const people = await db
          .select()
          .from(users)
          .where(eq(users.kind, 'operator'))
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
            yesNo(u.deactivatedAt === null),
            yesNo(u.archivedAt !== null),
            date(u.lastLoginAt),
            date(u.createdAt),
          ]),
        ];
      } else if (kind === 'races.csv') {
        const list = await db
          .select({
            race: races,
            stationCount: count(stations.id),
            slots: sum(stations.slots),
          })
          .from(races)
          .leftJoin(stations, eq(stations.raceId, races.id))
          .groupBy(races.id)
          .orderBy(asc(races.startDate));
        rows = [
          [
            'Race',
            'Start date',
            'End date',
            'Time zone',
            'Venue',
            'Status',
            'Stations',
            'Slots',
            'Archived',
          ],
          ...list.map(({ race: r, stationCount, slots }) => [
            r.name,
            r.startDate,
            r.endDate,
            r.timeZone,
            r.venue,
            RACE_STATUS_LABELS[r.status],
            stationCount,
            Number(slots ?? 0),
            yesNo(r.archivedAt !== null),
          ]),
        ];
      } else {
        const list = await db
          .select({
            race: races.name,
            raceDate: races.startDate,
            timeZone: races.timeZone,
            raceArchived: races.archivedAt,
            number: stations.number,
            station: stations.name,
            operator: users.fullName,
            callsign: users.callsign,
            startsAt: assignments.startsAt,
            endsAt: assignments.endsAt,
            attendance: assignments.attendance,
          })
          .from(assignments)
          .innerJoin(races, eq(races.id, assignments.raceId))
          .innerJoin(stations, eq(stations.id, assignments.stationId))
          .innerJoin(users, eq(users.id, assignments.userId))
          .orderBy(asc(races.startDate), asc(stations.number), asc(assignments.startsAt));
        const local = (d: Date, tz: string) => utcToZoned(d.toISOString(), tz).replace('T', ' ');
        rows = [
          [
            'Race',
            'Race date',
            'Station',
            'Operator',
            'Callsign',
            'Shift start',
            'Shift end',
            'Time zone',
            'Attendance',
            'Race archived',
          ],
          ...list.map((a) => [
            a.race,
            a.raceDate,
            `${String(a.number).padStart(2, '0')} ${a.station}`,
            a.operator,
            a.callsign,
            local(a.startsAt, a.timeZone),
            local(a.endsAt, a.timeZone),
            a.timeZone,
            a.attendance === 'worked' ? 'Worked' : a.attendance === 'no_show' ? 'No-show' : '',
            yesNo(a.raceArchived !== null),
          ]),
        ];
      }
      return reply
        .header('content-type', 'text/csv; charset=utf-8')
        .header('content-disposition', `attachment; filename="raceorg-${kind}"`)
        .header('cache-control', 'no-store')
        .send(toCsv(rows));
    },
  );
};
