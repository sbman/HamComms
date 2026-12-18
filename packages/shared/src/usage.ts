/** The figures on the Usage page (FR-16.5–FR-16.7). */
export const USAGE_FIGURES = [
  'database',
  'storage',
  'emails',
  'r2Storage',
  'r2ClassA',
  'r2ClassB',
] as const;
export type UsageFigureKey = (typeof USAGE_FIGURES)[number];

export interface UsageFigure {
  key: UsageFigureKey;
  label: string;
  /** What the figure counts: bytes, or a number of things. */
  unit: 'bytes' | 'count';
  used: number;
  /** The plan's limit, or null where there is none. */
  limit: number | null;
  /** Percent of the limit used, rounded down; null without a limit. */
  percent: number | null;
  /** At or past the warning level. */
  warning: boolean;
  /** How it was measured, or why part of it is missing. */
  note?: string;
}

export interface UsageReport {
  /** When the figures were put together. */
  measuredAt: string;
  warnPercent: number;
  figures: UsageFigure[];
  counts: { members: number; events: number; groups: number };
  /** FR-16.7: whether R2 analytics are configured, and whether Cloudflare answered. */
  r2: { configured: boolean; available: boolean; note?: string };
}

/** 1536 → "1.5 KB"; powers of 1024, one decimal below 10. */
export function formatBytes(bytes: number): string {
  const units = ['bytes', 'KB', 'MB', 'GB', 'TB'];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  if (unit === 0) return `${Math.round(value)} ${value === 1 ? 'byte' : 'bytes'}`;
  return `${value < 10 ? value.toFixed(1) : Math.round(value)} ${units[unit]}`;
}

/** A figure's amount for people: "2.3 GB" or "12,345". */
export const formatUsageAmount = (unit: UsageFigure['unit'], n: number) =>
  unit === 'bytes' ? formatBytes(n) : n.toLocaleString('en-US');
