import {
  CTCSS_TONES,
  FREQUENCY_KINDS,
  FREQUENCY_MODES,
  FREQUENCY_PRIORITIES,
  TONE_MODES,
} from '@raceorg/shared';
import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  check,
  doublePrecision,
  index,
  integer,
  pgTable,
  text,
  uniqueIndex,
  uuid,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core';
import { id, timestamps, timestamptz } from '../columns.ts';
import { users } from './auth.ts';
import { gearCategories } from './gear.ts';
import { races } from './races.ts';
import { reports } from './reports.ts';

/** People at the organization putting on the race (FR-4.5). */
export const raceContacts = pgTable(
  'race_contacts',
  {
    id: id(),
    raceId: uuid()
      .notNull()
      .references(() => races.id, { onDelete: 'cascade' }),
    name: text().notNull(),
    phone: text(),
    email: text(),
    notes: text(),
    /** Optional link to a Race Organizer account. */
    userId: uuid().references(() => users.id, { onDelete: 'set null' }),
    ...timestamps,
  },
  (t) => [index('race_contacts_race_id').on(t.raceId)],
);

/** Stations within a race (FR-5). */
export const stations = pgTable(
  'stations',
  {
    id: id(),
    raceId: uuid()
      .notNull()
      .references(() => races.id, { onDelete: 'cascade' }),
    number: integer().notNull(),
    name: text().notNull(),
    location: text(),
    latitude: doublePrecision(),
    longitude: doublePrecision(),
    opensAt: timestamptz().notNull(),
    closesAt: timestamptz().notNull(),
    slots: integer().notNull(),
    notes: text(),
    /** The station coordinating communications; at most one per race. */
    isNetControl: boolean().notNull().default(false),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('stations_one_net_control')
      .on(t.raceId)
      .where(sql`${t.isNetControl}`),
    // FR-5.7, FR-5.4, TR-4.5: enforced by the database as well as the API.
    uniqueIndex('stations_race_number_unique').on(t.raceId, t.number),
    check('stations_closes_after_opens', sql`${t.closesAt} > ${t.opensAt}`),
    check('stations_slots', sql`${t.slots} BETWEEN 1 AND 50`),
    check('stations_number', sql`${t.number} >= 0`),
    check(
      'stations_coordinates',
      sql`(${t.latitude} IS NULL) = (${t.longitude} IS NULL)
        AND (${t.latitude} IS NULL OR ${t.latitude} BETWEEN -90 AND 90)
        AND (${t.longitude} IS NULL OR ${t.longitude} BETWEEN -180 AND 180)`,
    ),
  ],
);

/** A station's optional required-gear list (FR-6.1, FR-6.2). */
export const stationGear = pgTable(
  'station_gear',
  {
    id: id(),
    stationId: uuid()
      .notNull()
      .references(() => stations.id, { onDelete: 'cascade' }),
    categoryId: uuid()
      .notNull()
      .references(() => gearCategories.id, { onDelete: 'restrict' }),
    quantity: integer().notNull(),
    notes: text(),
    sortOrder: integer().notNull().default(0),
  },
  (t) => [
    index('station_gear_station_id').on(t.stationId),
    check('station_gear_quantity', sql`${t.quantity} BETWEEN 1 AND 99`),
  ],
);

/**
 * Uploaded files (TR-7.2): metadata here, bytes in file storage under a
 * generated key. Linked to a race's documentation (FR-4.7).
 */
export const files = pgTable(
  'files',
  {
    id: id(),
    raceId: uuid().references(() => races.id, { onDelete: 'cascade' }),
    uploadedBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    originalName: text().notNull(),
    contentType: text().notNull(),
    sizeBytes: bigint({ mode: 'number' }).notNull(),
    storageKey: text().notNull().unique(),
    /** Set for an after-action report's attachments (FR-13.2); null for race documentation. */
    reportId: uuid().references((): AnyPgColumn => reports.id, { onDelete: 'cascade' }),
    ...timestamps,
  },
  (t) => [index('files_race_id').on(t.raceId), index('files_report_id').on(t.reportId)],
);

export type StationRow = typeof stations.$inferSelect;
export type FileRow = typeof files.$inferSelect;

const inList = (values: readonly string[]) => sql.raw(values.map((v) => `'${v}'`).join(', '));

/** Radio frequencies in the race's communications plan (FR-4.12). Stored in Hz. */
export const raceFrequencies = pgTable(
  'race_frequencies',
  {
    id: id(),
    raceId: uuid()
      .notNull()
      .references(() => races.id, { onDelete: 'cascade' }),
    name: text(),
    priority: text({ enum: FREQUENCY_PRIORITIES }).notNull(),
    kind: text({ enum: FREQUENCY_KINDS }).notNull(),
    mode: text({ enum: FREQUENCY_MODES }).notNull(),
    /** For a repeater, its output: what operators listen on. */
    frequencyHz: bigint({ mode: 'number' }).notNull(),
    /** Repeater shift: input = frequency + offset. Null for simplex. */
    offsetHz: bigint({ mode: 'number' }),
    toneMode: text({ enum: TONE_MODES }).notNull().default('none'),
    ctcss: text({ enum: CTCSS_TONES }),
    dcsCode: text(),
    /** The repeater's callsign. */
    callsign: text(),
    notes: text(),
    ...timestamps,
  },
  (t) => [
    index('race_frequencies_race_id').on(t.raceId),
    check('race_frequencies_priority', sql`${t.priority} IN (${inList(FREQUENCY_PRIORITIES)})`),
    check('race_frequencies_kind', sql`${t.kind} IN (${inList(FREQUENCY_KINDS)})`),
    check('race_frequencies_mode', sql`${t.mode} IN (${inList(FREQUENCY_MODES)})`),
    check('race_frequencies_tone_mode', sql`${t.toneMode} IN (${inList(TONE_MODES)})`),
    check('race_frequencies_positive', sql`${t.frequencyHz} > 0`),
    check(
      'race_frequencies_offset',
      sql`(${t.kind} = 'simplex' AND ${t.offsetHz} IS NULL)
        OR (${t.kind} = 'repeater' AND ${t.offsetHz} IS NOT NULL AND ${t.offsetHz} <> 0)`,
    ),
  ],
);

export type RaceFrequencyRow = typeof raceFrequencies.$inferSelect;
