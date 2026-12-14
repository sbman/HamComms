import {
  REPORT_PAGE_SIZE,
  utcToZoned,
  type ReportDetail,
  type ReportOptions,
  type ReportSummary,
} from '@raceorg/shared';
import { and, asc, count, desc, eq, inArray, isNull, ne, or, sql, type SQL } from 'drizzle-orm';
import { can, type Actor } from '../../auth/permissions.ts';
import type { Database } from '../../db/client.ts';
import {
  assignments,
  files,
  races,
  reports,
  stations,
  users,
  type Race,
  type ReportRow,
} from '../../db/schema/index.ts';
import { AppError, forbidden, notFound } from '../../lib/errors.ts';
import { getSettings } from '../settings/settings.repository.ts';

/** Today's date where the race is, "YYYY-MM-DD". */
export const todayAt = (timeZone: string, now = new Date()) =>
  utcToZoned(now.toISOString(), timeZone).slice(0, 10);

/** FR-13.9: Race Organizers have no access to reports. */
export function requireReader(actor: Actor) {
  if (!can.readReports(actor)) throw forbidden('Race Organizers don’t have access to reports.');
}

/** FR-13.3: why reports can't be written for this race yet, or null. */
export function reportingClosedReason(race: Race, now = new Date()): string | null {
  if (race.status === 'cancelled') return 'This race was cancelled.';
  if (todayAt(race.timeZone, now) < race.startDate)
    return `Reports can be written from race day, ${race.startDate}.`;
  return null;
}

/** Stations the actor worked in this race (not marked as a no-show). */
async function workedStations(db: Database, actorId: string, raceId: string) {
  return db
    .selectDistinct({ id: stations.id, number: stations.number, name: stations.name })
    .from(assignments)
    .innerJoin(stations, eq(stations.id, assignments.stationId))
    .where(
      and(
        eq(assignments.raceId, raceId),
        eq(assignments.userId, actorId),
        or(isNull(assignments.attendance), ne(assignments.attendance, 'no_show')),
      ),
    )
    .orderBy(asc(stations.number));
}

/** What the actor can report on for this race (FR-13.1, FR-13.3, FR-13.7). */
export async function reportOptions(
  db: Database,
  actor: Actor,
  race: Race,
): Promise<ReportOptions> {
  const mine = await db
    .select({ id: reports.id, stationId: reports.stationId })
    .from(reports)
    .where(and(eq(reports.raceId, race.id), eq(reports.authorId, actor.userId)));
  const worked = await workedStations(db, actor.userId, race.id);
  return {
    reason: reportingClosedReason(race),
    stations: worked.map((s) => ({
      ...s,
      reportId: mine.find((r) => r.stationId === s.id)?.id ?? null,
    })),
    raceLevel: {
      allowed: can.writeRaceReport(actor, race.id),
      reportId: mine.find((r) => r.stationId === null)?.id ?? null,
    },
  };
}

/** Checks the actor may write this report now, and returns the station label to keep. */
export async function checkCanWrite(
  db: Database,
  actor: Actor,
  race: Race,
  stationId: string | null,
): Promise<string | null> {
  const reason = reportingClosedReason(race);
  if (reason) throw new AppError(409, 'REPORTING_CLOSED', reason);
  if (stationId === null) {
    if (!can.writeRaceReport(actor, race.id))
      throw forbidden('Only the race’s Coordinators and Administrators write race-level reports.');
    return null;
  }
  const station = (await workedStations(db, actor.userId, race.id)).find((s) => s.id === stationId);
  if (!station)
    throw new AppError(403, 'FORBIDDEN', 'You can report only on a station you worked.', {
      stationId: 'You can report only on a station you worked.',
    });
  return `${String(station.number).padStart(2, '0')} ${station.name}`;
}

/** When the author can no longer change a report (FR-13.4). */
export async function editableUntil(db: Database, report: Pick<ReportRow, 'createdAt'>) {
  const { reportEditDays } = await getSettings(db);
  return new Date(report.createdAt.getTime() + reportEditDays * 86_400_000);
}

const summaryColumns = {
  report: reports,
  race: { id: races.id, name: races.name, startDate: races.startDate, timeZone: races.timeZone },
  author: { id: users.id, fullName: users.fullName, callsign: users.callsign },
};

function excerpt(r: ReportRow) {
  const text = (r.wentWell ?? r.issues ?? r.recommendations ?? '').replace(/\s+/g, ' ').trim();
  return text.length > 200 ? `${text.slice(0, 197)}…` : text;
}

function toSummary(
  row: {
    report: ReportRow;
    race: ReportSummary['race'];
    author: { id: string | null; fullName: string | null; callsign: string | null } | null;
  },
  attachments: number,
): ReportSummary {
  const r = row.report;
  return {
    id: r.id,
    race: row.race,
    station: r.stationLabel ? { id: r.stationId, label: r.stationLabel } : null,
    author:
      row.author?.id && row.author.fullName
        ? { id: row.author.id, fullName: row.author.fullName, callsign: row.author.callsign }
        : null,
    submittedAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
    excerpt: excerpt(r),
    attachmentCount: attachments,
  };
}

async function attachmentCounts(db: Database, reportIds: string[]) {
  if (reportIds.length === 0) return new Map<string, number>();
  const rows = await db
    .select({ reportId: files.reportId, total: count() })
    .from(files)
    .where(inArray(files.reportId, reportIds))
    .groupBy(files.reportId);
  return new Map(rows.map((r) => [r.reportId!, r.total]));
}

/** Reports readers may see: not archived, in races that aren't archived. */
const visible = and(isNull(reports.archivedAt), isNull(races.archivedAt));

export interface ReportFilters {
  raceId?: string;
  stationId?: string;
  authorId?: string;
  from?: string;
  until?: string;
  q?: string;
  page: number;
}

/** FR-13.6, TR-4.8: browse and filter, with full-text search, newest first. */
export async function listReports(db: Database, f: ReportFilters) {
  const conditions: (SQL | undefined)[] = [visible];
  if (f.raceId) conditions.push(eq(reports.raceId, f.raceId));
  if (f.stationId) conditions.push(eq(reports.stationId, f.stationId));
  if (f.authorId) conditions.push(eq(reports.authorId, f.authorId));
  if (f.from) conditions.push(sql`${races.startDate} >= ${f.from}`);
  if (f.until) conditions.push(sql`${races.startDate} <= ${f.until}`);
  const query = f.q ? sql`websearch_to_tsquery('english', ${f.q})` : null;
  if (query) conditions.push(sql`${reports.search} @@ ${query}`);
  const where = and(...conditions);

  const [{ total } = { total: 0 }] = await db
    .select({ total: count() })
    .from(reports)
    .innerJoin(races, eq(races.id, reports.raceId))
    .where(where);
  const rows = await db
    .select(summaryColumns)
    .from(reports)
    .innerJoin(races, eq(races.id, reports.raceId))
    .leftJoin(users, eq(users.id, reports.authorId))
    .where(where)
    .orderBy(
      ...(query ? [desc(sql`ts_rank(${reports.search}, ${query})`)] : []),
      desc(races.startDate),
      desc(reports.createdAt),
    )
    .limit(REPORT_PAGE_SIZE)
    .offset((f.page - 1) * REPORT_PAGE_SIZE);
  const counts = await attachmentCounts(
    db,
    rows.map((r) => r.report.id),
  );
  return {
    reports: rows.map((r) => toSummary(r, counts.get(r.report.id) ?? 0)),
    total,
    page: f.page,
    pageSize: REPORT_PAGE_SIZE,
  };
}

/** One report for reading, with its attachments and whether the viewer may change it. */
export async function reportDetail(db: Database, actor: Actor, id: string): Promise<ReportDetail> {
  const [row] = await db
    .select(summaryColumns)
    .from(reports)
    .innerJoin(races, eq(races.id, reports.raceId))
    .leftJoin(users, eq(users.id, reports.authorId))
    .where(and(eq(reports.id, id), visible));
  if (!row) throw notFound('Report not found.');
  const attached = await db
    .select({
      id: files.id,
      name: files.originalName,
      contentType: files.contentType,
      sizeBytes: files.sizeBytes,
    })
    .from(files)
    .where(eq(files.reportId, id))
    .orderBy(asc(files.createdAt));
  const until = await editableUntil(db, row.report);
  return {
    ...toSummary(row, attached.length),
    wentWell: row.report.wentWell,
    issues: row.report.issues,
    recommendations: row.report.recommendations,
    files: attached,
    canEdit: row.report.authorId === actor.userId && new Date() < until,
    editableUntil: until.toISOString(),
  };
}

/** The report row for an author's change; throws unless they can still edit it. */
export async function loadOwnEditable(db: Database, actor: Actor, id: string) {
  const [row] = await db
    .select({ report: reports })
    .from(reports)
    .innerJoin(races, eq(races.id, reports.raceId))
    .where(and(eq(reports.id, id), visible));
  if (!row) throw notFound('Report not found.');
  if (row.report.authorId !== actor.userId) throw forbidden('Only the author can change a report.');
  if (new Date() >= (await editableUntil(db, row.report)))
    throw new AppError(409, 'EDIT_WINDOW_CLOSED', 'This report can no longer be changed.');
  return row.report;
}
