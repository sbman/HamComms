import { describe, expect, it } from 'vitest';
import {
  formatMhz,
  formatOffset,
  mhzToHz,
  eventFrequencySchema,
  sortFrequencies,
} from './frequencies.ts';

const base = {
  name: 'Course net',
  priority: 'primary',
  kind: 'simplex',
  mode: 'fm',
  frequency: '146.52',
  offset: null,
  toneMode: 'none',
  ctcss: null,
  dcsCode: null,
  callsign: null,
  notes: null,
};

describe('frequencies (FR-4.12)', () => {
  it('converts MHz to Hz without rounding errors, and back', () => {
    expect(mhzToHz('146.52')).toBe(146_520_000);
    expect(mhzToHz('7.2385')).toBe(7_238_500);
    expect(mhzToHz('-0.6', true)).toBe(-600_000);
    expect(mhzToHz('−5', true)).toBe(-5_000_000);
    expect(mhzToHz('+0.6')).toBeNull();
    expect(mhzToHz('abc')).toBeNull();
    expect(formatMhz(146_520_000)).toBe('146.520');
    expect(formatMhz(7_238_500)).toBe('7.2385');
    expect(formatOffset(600_000)).toBe('+0.600');
    expect(formatOffset(-5_000_000)).toBe('−5.000');
  });

  it('accepts a simplex frequency', () => {
    const r = eventFrequencySchema.safeParse(base);
    expect(r.success && r.data.frequency).toBe(146_520_000);
  });

  it('needs an offset for a repeater, and a tone or code for the chosen tone mode', () => {
    const issues = (input: object) =>
      eventFrequencySchema.safeParse({ ...base, ...input }).error?.issues.map((i) => i.path[0]);
    expect(issues({ kind: 'repeater' })).toEqual(['offset']);
    expect(issues({ kind: 'repeater', offset: '+0.600', toneMode: 'tone' })).toEqual(['ctcss']);
    expect(
      issues({ kind: 'repeater', offset: '+0.600', toneMode: 'tone', ctcss: '100.0' }),
    ).toBeUndefined();
    expect(issues({ toneMode: 'dcs', dcsCode: '089' })).toEqual(['dcsCode']);
    expect(issues({ toneMode: 'dcs', dcsCode: '023n' })).toBeUndefined();
    expect(issues({ frequency: '0.01' })).toEqual(['frequency']);
  });

  it('lists primary, then secondary, backup and other, lowest first', () => {
    const list = sortFrequencies([
      { priority: 'backup', frequencyHz: 1 },
      { priority: 'primary', frequencyHz: 3 },
      { priority: 'primary', frequencyHz: 2 },
      { priority: 'other', frequencyHz: 0 },
    ] as const);
    expect(list.map((f) => `${f.priority}${f.frequencyHz}`)).toEqual([
      'primary2',
      'primary3',
      'backup1',
      'other0',
    ]);
  });
});
