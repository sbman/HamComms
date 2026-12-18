import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  date,
  doublePrecision,
  index,
  integer,
  pgTable,
  text,
  uniqueIndex,
  uuid,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core';
import { EVENT_STATUSES, EVENT_VISIBILITIES } from '@hamcomms/shared';
import { archivedAt, id, timestamps, timestamptz } from '../columns.ts';
import { users } from './auth.ts';
import { groups } from './groups.ts';

/**
 * Kinds of event (FR-4.13): foot race, parade, emergency exercise and so on.
 * Administrators add, rename, reorder and retire them; a retired type stays on
 * existing events but can't be chosen for new ones.
 */
export const eventTypes = pgTable(
  'event_types',
  {
    id: id(),
    name: text().notNull(),
    sortOrder: integer().notNull().default(0),
    archivedAt: archivedAt(),
    ...timestamps,
  },
  (t) => [uniqueIndex('event_types_name_unique').on(sql`lower(${t.name})`)],
);

/** Events (FR-4.3–4.8, FR-4.16, FR-4.17). Stations, contacts and files are in event-details.ts. */
export const events = pgTable(
  'events',
  {
    id: id(),
    name: text().notNull(),
    startDate: date({ mode: 'string' }).notNull(),
    endDate: date({ mode: 'string' }).notNull(),
    /** IANA time zone, e.g. America/Denver (TR-4.3). */
    timeZone: text().notNull(),
    status: text({ enum: EVENT_STATUSES }).notNull().default('draft'),
    eventTypeId: uuid()
      .notNull()
      .references(() => eventTypes.id, { onDelete: 'restrict' }),
    /** The venue's name, e.g. "Ridgeline Trailhead". */
    venue: text(),
    /** The place as an address or description (FR-4.3); looked up or typed. */
    location: text(),
    /** Map point, from a lookup (TR-13.8) or typed. */
    latitude: doublePrecision(),
    longitude: doublePrecision(),
    /** ISO 3166-1 alpha-2, upper case (FR-4.14). */
    countryCode: text(),
    /** First-level division, e.g. Colorado; its ISO 3166-2 code when known, e.g. US-CO. */
    regionName: text(),
    regionCode: text(),
    /** Second-level division (FR-4.14): a county or district, e.g. Larimer County. */
    county: text(),
    /** City, town or village. */
    locality: text(),
    /** The point and region came from Nominatim, so its attribution is shown (TR-13.6). */
    geocoded: boolean().notNull().default(false),
    /** FR-4.18: who can see and request to work the event. */
    visibility: text({ enum: EVENT_VISIBILITIES }).notNull().default('public'),
    /** FR-4.19: for Group visibility, the group whose members see it. */
    visibleGroupId: uuid().references(() => groups.id, { onDelete: 'set null' }),
    /** FR-13.5: its after-action reports are shared with all members. */
    reportsShared: boolean().notNull().default(false),
    /** FR-4.23: a Public event's summary is on the public page unless this is false. */
    publicListing: boolean().notNull().default(true),
    /** FR-4.10: the event this one was copied from, for "earlier years". */
    copiedFromId: uuid().references((): AnyPgColumn => events.id, { onDelete: 'set null' }),
    trackingMethod: text(),
    /** Sanitized rich-text HTML (FR-4.7, FR-4.8, TR-5.15). */
    documentation: text().notNull().default(''),
    guidelines: text().notNull().default(''),
    /**
     * The Event Administrator who owns the event (FR-1.18, TR-4.5). Null when
     * the owner gave up the role or had it revoked: the event is then
     * read-only until an Administrator transfers it (FR-1.17). Phase 17 adds
     * a group as the other kind of owner.
     */
    ownerId: uuid().references(() => users.id, { onDelete: 'set null' }),
    /** FR-17.10: a group owns it instead, run by all the group's Group Managers. */
    ownerGroupId: uuid().references(() => groups.id, { onDelete: 'restrict' }),
    /** FR-4.17: hidden from everyone but its managers and Administrators while set. */
    suspendedAt: timestamptz(),
    suspensionReason: text(),
    archivedAt: archivedAt(),
    /** FR-15.13: when its Event Administrators were told it is due for removal. */
    removalNoticeSentAt: timestamptz(),
    /** FR-15.14: kept for reference: never in the removal list while set. */
    removalExemptReason: text(),
    removalExemptAt: timestamptz(),
    ...timestamps,
  },
  (t) => [
    index('events_owner_id').on(t.ownerId),
    // TR-4.12: distance search ("within N km").
    index('events_earth')
      .using('gist', sql`ll_to_earth(${t.latitude}, ${t.longitude})`)
      .where(sql`${t.latitude} IS NOT NULL`),
    index('events_start_date').on(t.startDate),
    index('events_event_type_id').on(t.eventTypeId),
    check('events_visibility', sql`${t.visibility} IN ('public', 'invite', 'group')`),
    check(
      'events_visible_group',
      sql`(${t.visibility} = 'group') = (${t.visibleGroupId} IS NOT NULL)`,
    ),
    // TR-4.5: one owner, a person or a group, never both.
    check('events_one_owner', sql`${t.ownerId} IS NULL OR ${t.ownerGroupId} IS NULL`),
    index('events_owner_group_id').on(t.ownerGroupId),
    index('events_visible_group_id').on(t.visibleGroupId),
    check(
      'events_coordinates',
      sql`(${t.latitude} IS NULL) = (${t.longitude} IS NULL)
        AND (${t.latitude} IS NULL OR ${t.latitude} BETWEEN -90 AND 90)
        AND (${t.longitude} IS NULL OR ${t.longitude} BETWEEN -180 AND 180)`,
    ),
    check('events_country_code', sql`${t.countryCode} ~ '^[A-Z]{2}$'`),
    check('events_suspension', sql`(${t.suspendedAt} IS NULL) = (${t.suspensionReason} IS NULL)`),
    check('events_dates', sql`${t.endDate} >= ${t.startDate}`),
    check(
      'events_status',
      sql`${t.status} IN ('draft', 'planned', 'open', 'staffed', 'completed', 'cancelled')`,
    ),
  ],
);

export type Event = typeof events.$inferSelect;
export type EventType = typeof eventTypes.$inferSelect;
