import { sql } from 'drizzle-orm';

/**
 * A full-text query that matches words starting with what was typed
 * ("ridge" finds "Ridgeline"), for names and short fields (TR-4.8). Only
 * letters and digits are kept, and the result is passed as a parameter.
 */
export function prefixQuery(text: string | undefined) {
  const words = text?.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  if (words.length === 0) return null;
  return sql`to_tsquery('simple', ${words.map((w) => `${w}:*`).join(' & ')})`;
}
