import {
  GEAR_BAND_CODES,
  GEAR_ICON_NAMES,
  type GearBand,
  GEAR_MODES,
  type GearIconName,
  type GearItem,
  type GearMode,
} from '@hamcomms/shared';
import { asc, eq } from 'drizzle-orm';
import { z } from 'zod';
import type { Database } from '../../db/client.ts';
import { gearCategories, gearItems } from '../../db/schema/index.ts';

export const gearItemResponseSchema = z.object({
  id: z.string(),
  categoryId: z.string(),
  categoryName: z.string(),
  icon: z.enum(GEAR_ICON_NAMES).nullable(),
  isRadio: z.boolean(),
  description: z.string().nullable(),
  quantity: z.number(),
  notes: z.string().nullable(),
  bandCodes: z.array(z.enum(GEAR_BAND_CODES)),
  otherBands: z.string().nullable(),
  modes: z.array(z.enum(GEAR_MODES)),
  powerWatts: z.number().nullable(),
});

export const gearCategoryResponseSchema = z.object({
  id: z.string(),
  name: z.string(),
  icon: z.enum(GEAR_ICON_NAMES).nullable(),
  isRadio: z.boolean(),
  sortOrder: z.number(),
  archived: z.boolean(),
});

/** Icons are stored as text; anything not in the current icon set shows no icon. */
export const knownIcon = (icon: string | null): GearIconName | null =>
  icon && (GEAR_ICON_NAMES as readonly string[]).includes(icon) ? (icon as GearIconName) : null;

/** A user's gear, in category order (FR-8.1). */
export async function listGear(db: Database, userId: string): Promise<GearItem[]> {
  const rows = await db
    .select({ item: gearItems, category: gearCategories })
    .from(gearItems)
    .innerJoin(gearCategories, eq(gearCategories.id, gearItems.categoryId))
    .where(eq(gearItems.userId, userId))
    .orderBy(asc(gearCategories.sortOrder), asc(gearItems.description));
  return rows.map(({ item, category }) => ({
    id: item.id,
    categoryId: category.id,
    categoryName: category.name,
    icon: knownIcon(category.icon),
    isRadio: category.isRadio,
    description: item.description,
    quantity: item.quantity,
    notes: item.notes,
    bandCodes: item.bandCodes.filter((b): b is GearBand =>
      (GEAR_BAND_CODES as readonly string[]).includes(b),
    ),
    otherBands: item.otherBands,
    modes: item.modes.filter((m): m is GearMode => (GEAR_MODES as readonly string[]).includes(m)),
    powerWatts: item.powerWatts,
  }));
}
