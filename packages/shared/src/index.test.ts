import { describe, expect, it } from 'vitest';
import { normalizeCallsign } from './index.ts';

describe('normalizeCallsign', () => {
  it('FR-7.2 stores callsigns in upper case', () => {
    expect(normalizeCallsign('n0call')).toBe('N0CALL');
  });

  it('trims surrounding whitespace', () => {
    expect(normalizeCallsign('  n0call ')).toBe('N0CALL');
  });
});
