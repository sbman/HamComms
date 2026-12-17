import { z } from 'zod';
import { optionalText } from './profile.ts';

/** How a frequency is used in the event's plan (FR-4.12). */
export const FREQUENCY_PRIORITIES = ['primary', 'secondary', 'backup', 'other'] as const;
export type FrequencyPriority = (typeof FREQUENCY_PRIORITIES)[number];
export const FREQUENCY_PRIORITY_LABELS: Record<FrequencyPriority, string> = {
  primary: 'Primary',
  secondary: 'Secondary',
  backup: 'Backup',
  other: 'Other',
};

export const FREQUENCY_KINDS = ['simplex', 'repeater'] as const;
export type FrequencyKind = (typeof FREQUENCY_KINDS)[number];
export const FREQUENCY_KIND_LABELS: Record<FrequencyKind, string> = {
  simplex: 'Simplex',
  repeater: 'Repeater',
};

export const FREQUENCY_MODES = [
  'fm',
  'nfm',
  'am',
  'usb',
  'lsb',
  'dmr',
  'dstar',
  'ysf',
  'p25',
  'other',
] as const;
export type FrequencyMode = (typeof FREQUENCY_MODES)[number];
export const FREQUENCY_MODE_LABELS: Record<FrequencyMode, string> = {
  fm: 'FM',
  nfm: 'Narrow FM',
  am: 'AM',
  usb: 'USB',
  lsb: 'LSB',
  dmr: 'DMR',
  dstar: 'D-STAR',
  ysf: 'System Fusion (C4FM)',
  p25: 'P25',
  other: 'Other',
};

/**
 * Sub-audible signalling: none; a CTCSS (PL) tone sent on transmit; CTCSS on
 * transmit and receive (tone squelch); or a DCS code.
 */
export const TONE_MODES = ['none', 'tone', 'tsql', 'dcs'] as const;
export type ToneMode = (typeof TONE_MODES)[number];
export const TONE_MODE_LABELS: Record<ToneMode, string> = {
  none: 'None',
  tone: 'PL tone (transmit)',
  tsql: 'Tone squelch (transmit and receive)',
  dcs: 'DCS',
};

/** The standard CTCSS tones, in Hz. */
export const CTCSS_TONES = [
  '67.0',
  '69.3',
  '71.9',
  '74.4',
  '77.0',
  '79.7',
  '82.5',
  '85.4',
  '88.5',
  '91.5',
  '94.8',
  '97.4',
  '100.0',
  '103.5',
  '107.2',
  '110.9',
  '114.8',
  '118.8',
  '123.0',
  '127.3',
  '131.8',
  '136.5',
  '141.3',
  '146.2',
  '150.0',
  '151.4',
  '156.7',
  '159.8',
  '162.2',
  '165.5',
  '167.9',
  '171.3',
  '173.8',
  '177.3',
  '179.9',
  '183.5',
  '186.2',
  '189.9',
  '192.8',
  '196.6',
  '199.5',
  '203.5',
  '206.5',
  '210.7',
  '218.1',
  '225.7',
  '229.1',
  '233.6',
  '241.8',
  '250.3',
  '254.1',
] as const;
export type CtcssTone = (typeof CTCSS_TONES)[number];

const MAX_HZ = 300_000_000_000; // 300 GHz

/**
 * "146.52" MHz → 146520000 Hz, using the digits rather than floating point.
 * Accepts a leading + or − (also the Unicode minus) when `signed`.
 */
export function mhzToHz(value: string, signed = false): number | null {
  const text = value.trim().replace('−', '-');
  const match = (
    signed ? /^([+-]?)(\d{1,6})(?:\.(\d{1,6}))?$/ : /^()(\d{1,6})(?:\.(\d{1,6}))?$/
  ).exec(text);
  if (!match) return null;
  const [, sign, whole, fraction = ''] = match;
  const hz = Number(whole) * 1_000_000 + Number(fraction.padEnd(6, '0'));
  return sign === '-' ? -hz : hz;
}

/** 146520000 → "146.520": at least three decimals, more only when needed. */
export function formatMhz(hz: number): string {
  const sign = hz < 0 ? '−' : '';
  const abs = Math.abs(hz);
  const whole = Math.floor(abs / 1_000_000);
  const fraction = String(abs % 1_000_000)
    .padStart(6, '0')
    .replace(/0+$/, '')
    .padEnd(3, '0');
  return `${sign}${whole}.${fraction}`;
}

/** A shift as written on a repeater listing: "+0.600", "−5.000". */
export const formatOffset = (hz: number) => (hz > 0 ? `+${formatMhz(hz)}` : formatMhz(hz));

const mhz = (signed: boolean) =>
  z
    .string()
    .trim()
    .transform((v, ctx) => {
      const hz = mhzToHz(v, signed);
      if (hz === null) {
        ctx.addIssue({
          code: 'custom',
          message: signed ? 'Enter MHz, like +0.600 or -5.' : 'Enter MHz, like 146.520.',
        });
        return z.NEVER;
      }
      return hz;
    });

/**
 * A radio frequency in an event's communications plan (FR-4.12). Frequencies are
 * entered in MHz and stored in Hz. A repeater's frequency is its output (what
 * operators listen on); the offset gives the input.
 */
export const eventFrequencyFieldsSchema = z.object({
  name: optionalText(80),
  priority: z.enum(FREQUENCY_PRIORITIES, { error: 'Choose primary, secondary, backup or other.' }),
  kind: z.enum(FREQUENCY_KINDS, { error: 'Choose simplex or repeater.' }),
  mode: z.enum(FREQUENCY_MODES, { error: 'Choose a mode.' }),
  frequency: mhz(false),
  offset: z.union([mhz(true), z.literal('').transform(() => null), z.null()]),
  toneMode: z.enum(TONE_MODES),
  ctcss: z.enum(CTCSS_TONES, { error: 'Choose a tone.' }).nullable(),
  dcsCode: z
    .string()
    .trim()
    .toUpperCase()
    .transform((v) => (v === '' ? null : v))
    .nullable(),
  callsign: z
    .string()
    .trim()
    .toUpperCase()
    .max(12, { error: 'Use at most 12 characters.' })
    .transform((v) => (v === '' ? null : v))
    .nullable(),
  notes: optionalText(1000),
});

type FrequencyFields = z.output<typeof eventFrequencyFieldsSchema>;

export const eventFrequencyRules = (f: FrequencyFields, ctx: z.RefinementCtx) => {
  const issue = (path: keyof FrequencyFields, message: string) =>
    ctx.addIssue({ code: 'custom', path: [path], message });
  if (f.frequency < 100_000 || f.frequency > MAX_HZ)
    issue('frequency', 'Enter a frequency between 0.1 MHz and 300,000 MHz.');
  if (f.kind === 'repeater') {
    if (f.offset === null || f.offset === 0)
      issue('offset', 'Enter the repeater’s offset, like +0.600 or -5.');
    else if (f.frequency + f.offset <= 0 || f.frequency + f.offset > MAX_HZ)
      issue('offset', 'The offset puts the input frequency out of range.');
  }
  if ((f.toneMode === 'tone' || f.toneMode === 'tsql') && f.ctcss === null)
    issue('ctcss', 'Choose a tone.');
  if (f.toneMode === 'dcs' && (f.dcsCode === null || !/^[0-7]{3}[NI]?$/.test(f.dcsCode)))
    issue('dcsCode', 'Enter a three-digit DCS code, like 023 or 023N.');
};

export const eventFrequencySchema = eventFrequencyFieldsSchema.superRefine(eventFrequencyRules);
export type EventFrequencyInput = z.output<typeof eventFrequencySchema>;
/** What the form sends: frequencies as MHz text, converted and checked by the API. */
export type EventFrequencyBody = z.input<typeof eventFrequencySchema>;

/** A frequency as the API returns it. Simplex frequencies have no offset. */
export interface EventFrequency {
  id: string;
  name: string | null;
  priority: FrequencyPriority;
  kind: FrequencyKind;
  mode: FrequencyMode;
  frequencyHz: number;
  offsetHz: number | null;
  toneMode: ToneMode;
  ctcss: CtcssTone | null;
  dcsCode: string | null;
  callsign: string | null;
  notes: string | null;
}

/** Primary first, then secondary, backup and other; lowest frequency first within each. */
export function sortFrequencies<T extends Pick<EventFrequency, 'priority' | 'frequencyHz'>>(
  list: T[],
): T[] {
  return [...list].sort(
    (a, b) =>
      FREQUENCY_PRIORITIES.indexOf(a.priority) - FREQUENCY_PRIORITIES.indexOf(b.priority) ||
      a.frequencyHz - b.frequencyHz,
  );
}

/** The tone setting in words: "PL 100.0", "TSQL 100.0", "DCS 023N", or null. */
export function describeTone(f: Pick<EventFrequency, 'toneMode' | 'ctcss' | 'dcsCode'>) {
  if (f.toneMode === 'tone' && f.ctcss) return `PL ${f.ctcss}`;
  if (f.toneMode === 'tsql' && f.ctcss) return `TSQL ${f.ctcss}`;
  if (f.toneMode === 'dcs' && f.dcsCode) return `DCS ${f.dcsCode}`;
  return null;
}
