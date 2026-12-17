import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  integer,
  pgTable,
  text,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { archivedAt, id, timestamps } from '../columns.ts';
import { users } from './auth.ts';

/**
 * Gear categories (FR-8.2), each with an icon from the gear icon set
 * (Style Guide §5.2). Administrators can rename, reorder, add and retire them
 * (FR-8.6). A retired category stays on existing items but can't be chosen.
 */
export const gearCategories = pgTable(
  'gear_categories',
  {
    id: id(),
    name: text().notNull(),
    icon: text(),
    /** Radios have bands, modes and power output (FR-8.3). */
    isRadio: boolean().notNull().default(false),
    sortOrder: integer().notNull().default(0),
    archivedAt: archivedAt(),
    ...timestamps,
  },
  (t) => [uniqueIndex('gear_categories_name_unique').on(sql`lower(${t.name})`)],
);

/** Gear an operator owns and could bring to an event (FR-8.1–8.4). */
export const gearItems = pgTable(
  'gear_items',
  {
    id: id(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    categoryId: uuid()
      .notNull()
      .references(() => gearCategories.id, { onDelete: 'restrict' }),
    description: text(),
    quantity: integer().notNull().default(1),
    notes: text(),
    /** Common bands from GEAR_BANDS (FR-8.3). */
    bandCodes: text()
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    /** Bands not in the list, as free text. Stored in the original `bands` column. */
    otherBands: text('bands'),
    modes: text()
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    powerWatts: integer(),
    ...timestamps,
  },
  (t) => [
    index('gear_items_user_id').on(t.userId),
    index('gear_items_category_id').on(t.categoryId),
    check('gear_items_quantity', sql`${t.quantity} BETWEEN 1 AND 99`),
    check('gear_items_power', sql`${t.powerWatts} IS NULL OR ${t.powerWatts} >= 0`),
  ],
);

export type GearCategoryRow = typeof gearCategories.$inferSelect;
export type GearItemRow = typeof gearItems.$inferSelect;
