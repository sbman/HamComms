import { sql } from 'drizzle-orm';
import { boolean, customType, date, index, pgTable, text, unique, uuid } from 'drizzle-orm/pg-core';
import { archivedAt, id, timestamps } from '../columns.ts';
import { users } from './auth.ts';
import { stations } from './event-details.ts';
import { events } from './events.ts';

const tsvector = customType<{ data: string }>({ dataType: () => 'tsvector' });

/**
 * An after-action report (FR-13): for a station the author worked, or for the
 * whole event when `stationId` is null (FR-13.7). `stationLabel` keeps the
 * station's number and name as they were, so the report still makes sense if
 * the station is later renamed or removed. `search` is kept up to date by
 * PostgreSQL for full-text search (TR-4.8).
 */
export const reports = pgTable(
  'reports',
  {
    id: id(),
    eventId: uuid()
      .notNull()
      .references(() => events.id, { onDelete: 'cascade' }),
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
    // One report per author per station (or per event, for event-level reports).
    unique('reports_event_station_author_unique')
      .on(t.eventId, t.stationId, t.authorId)
      .nullsNotDistinct(),
    index('reports_event_id').on(t.eventId),
    index('reports_author_id').on(t.authorId),
    index('reports_search').using('gin', t.search),
  ],
);

/**
 * A past event an operator worked before HamComms, added by an Administrator
 * (FR-14.4). The event need not exist in HamComms.
 */
export const historyEntries = pgTable(
  'history_entries',
  {
    id: id(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    eventName: text().notNull(),
    eventDate: date().notNull(),
    stationName: text(),
    /** FR-15.12: kept from a removed event. */
    eventTypeName: text(),
    region: text(),
    notes: text(),
    /** FR-14.6: added by the operator themselves, shown as self-reported. */
    selfReported: boolean().notNull().default(false),
    createdBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    ...timestamps,
  },
  (t) => [index('history_entries_user_id').on(t.userId)],
);

export type ReportRow = typeof reports.$inferSelect;
