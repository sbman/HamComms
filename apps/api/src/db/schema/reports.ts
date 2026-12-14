import { sql } from 'drizzle-orm';
import { customType, date, index, pgTable, text, unique, uuid } from 'drizzle-orm/pg-core';
import { archivedAt, id, timestamps } from '../columns.ts';
import { users } from './auth.ts';
import { stations } from './race-details.ts';
import { races } from './races.ts';

const tsvector = customType<{ data: string }>({ dataType: () => 'tsvector' });

/**
 * An after-action report (FR-13): for a station the author worked, or for the
 * whole race when `stationId` is null (FR-13.7). `stationLabel` keeps the
 * station's number and name as they were, so the report still makes sense if
 * the station is later renamed or removed. `search` is kept up to date by
 * PostgreSQL for full-text search (TR-4.8).
 */
export const reports = pgTable(
  'reports',
  {
    id: id(),
    raceId: uuid()
      .notNull()
      .references(() => races.id, { onDelete: 'cascade' }),
    stationId: uuid().references(() => stations.id, { onDelete: 'set null' }),
    stationLabel: text(),
    authorId: uuid().references(() => users.id, { onDelete: 'set null' }),
    wentWell: text(),
    issues: text(),
    recommendations: text(),
    search: tsvector().generatedAlwaysAs(
      sql`to_tsvector('english', coalesce(station_label, '') || ' ' || coalesce(went_well, '') || ' ' || coalesce(issues, '') || ' ' || coalesce(recommendations, ''))`,
    ),
    ...timestamps,
    archivedAt: archivedAt(),
  },
  (t) => [
    // One report per author per station (or per race, for race-level reports).
    unique('reports_race_station_author_unique')
      .on(t.raceId, t.stationId, t.authorId)
      .nullsNotDistinct(),
    index('reports_race_id').on(t.raceId),
    index('reports_author_id').on(t.authorId),
    index('reports_search').using('gin', t.search),
  ],
);

/**
 * A past race an operator worked before RaceOrg, added by an Administrator
 * (FR-14.4). The race need not exist in RaceOrg.
 */
export const historyEntries = pgTable(
  'history_entries',
  {
    id: id(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    raceName: text().notNull(),
    raceDate: date().notNull(),
    stationName: text(),
    notes: text(),
    createdBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    ...timestamps,
  },
  (t) => [index('history_entries_user_id').on(t.userId)],
);

export type ReportRow = typeof reports.$inferSelect;
