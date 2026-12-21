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
  /** FR-16.8: the month's R2 cost, estimated. */
  r2Cost: R2CostEstimate;
}

/** FR-16.8, TR-13.17: R2 prices in US dollars, and the free allowances. */
export interface R2Prices {
  storagePerGb: number;
  freeStorageGb: number;
  classAPerMillion: number;
  freeClassAMillions: number;
  classBPerMillion: number;
  freeClassBMillions: number;
}

/** Cloudflare's R2 Standard prices (December 2026), the settings' defaults. */
export const R2_DEFAULT_PRICES: R2Prices = {
  storagePerGb: 0.0185,
  freeStorageGb: 10,
  classAPerMillion: 4.5,
  freeClassAMillions: 1,
  classBPerMillion: 0.36,
  freeClassBMillions: 10,
};

export interface R2CostLine {
  key: 'storage' | 'classA' | 'classB';
  label: string;
  /** GB stored, or millions of operations; null when not measured. */
  used: number | null;
  unit: 'GB' | 'million';
  /** The free allowance, in the same unit. */
  free: number;
  /** Dollars per GB-month, or per million operations. */
  price: number;
  /** Dollars, to the cent; null when not measured. */
  cost: number | null;
}

export interface R2CostEstimate {
  /** Cloudflare's own figures, or (storage only) what the app measures itself. */
  source: 'cloudflare' | 'measured';
  lines: R2CostLine[];
  /** Dollars, the measured lines added up. */
  total: number;
}

const cents = (dollars: number) => Math.round(dollars * 100) / 100;
const GIB = 1024 ** 3;

/**
 * FR-16.8: the month's R2 cost from what was stored and done: what's past each
 * free allowance, at its price, never below $0. Operations are null without
 * Cloudflare's figures.
 */
export function estimateR2Cost(
  used: { storageBytes: number; classAOps: number | null; classBOps: number | null },
  prices: R2Prices,
  source: R2CostEstimate['source'],
): R2CostEstimate {
  const line = (
    key: R2CostLine['key'],
    label: string,
    amount: number | null,
    unit: R2CostLine['unit'],
    free: number,
    price: number,
  ): R2CostLine => ({
    key,
    label,
    used: amount,
    unit,
    free,
    price,
    cost: amount === null ? null : cents(Math.max(0, amount - free) * price),
  });
  const millions = (ops: number | null) => (ops === null ? null : ops / 1_000_000);
  const lines = [
    line(
      'storage',
      'Storage',
      used.storageBytes / GIB,
      'GB',
      prices.freeStorageGb,
      prices.storagePerGb,
    ),
    line(
      'classA',
      'Class A operations (writes and lists)',
      millions(used.classAOps),
      'million',
      prices.freeClassAMillions,
      prices.classAPerMillion,
    ),
    line(
      'classB',
      'Class B operations (reads)',
      millions(used.classBOps),
      'million',
      prices.freeClassBMillions,
      prices.classBPerMillion,
    ),
  ];
  return { source, lines, total: cents(lines.reduce((n, l) => n + (l.cost ?? 0), 0)) };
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
