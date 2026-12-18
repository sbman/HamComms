import { describe, expect, it } from 'vitest';
import {
  checkLicence,
  createCallookSource,
  namesMatch,
  type LicenceRecord,
  type LicenceSource,
} from './licences.ts';

const record = (fullName: string, given?: string, family?: string): LicenceRecord => ({
  callsign: 'N0CALL',
  active: true,
  givenName: given ?? null,
  familyName: family ?? null,
  fullName,
});

describe('name matching (TR-13.2)', () => {
  it('matches the family name and the given name or its initial, ignoring case, accents and punctuation', () => {
    expect(namesMatch('Parker Operator', record('PARKER Q OPERATOR'))).toBe(true);
    expect(namesMatch('P. Operator', record('PARKER Q OPERATOR'))).toBe(true);
    expect(namesMatch('José Núñez', record('JOSE NUNEZ'))).toBe(true);
    expect(namesMatch('Parker Operator Jr.', record('PARKER OPERATOR'))).toBe(true);
    expect(namesMatch('Pat Operator', record('PARKER OPERATOR'))).toBe(false);
    expect(namesMatch('Parker Volunteer', record('PARKER OPERATOR'))).toBe(false);
    expect(namesMatch('Operator', record('PARKER OPERATOR'))).toBe(false);
    expect(namesMatch('Ana Garcia', record('', 'ANA', 'GARCIA LOPEZ'))).toBe(false);
    expect(namesMatch('Ana Lopez', record('', 'ANA', 'GARCIA LOPEZ'))).toBe(true);
    // FR-17.20: a club's licence never matches a person, even by the club's own words.
    expect(
      namesMatch('Ridgeline Club', { ...record('RIDGELINE AMATEUR RADIO CLUB'), entity: true }),
    ).toBe(false);
  });
});

describe('licence sources (TR-13.1, TR-13.4)', () => {
  it('reads callook.info: valid, invalid, updating and failures', async () => {
    const original = globalThis.fetch;
    const replies: Record<string, unknown> = {
      N2OPA: {
        status: 'VALID',
        type: 'PERSON',
        name: 'PARKER Q OPERATOR',
        otherInfo: { expiryDate: '01/01/2099' },
      },
      N0OLD: {
        status: 'VALID',
        type: 'PERSON',
        name: 'OLD TIMER',
        otherInfo: { expiryDate: '01/01/2001' },
      },
      N0NONE: { status: 'INVALID' },
      N0UPD: { status: 'UPDATING' },
      N0NULL: null,
      N0ODD: { status: 'VALID', name: 42 },
      N0DATE: { status: 'VALID', name: 'ODD DATE', otherInfo: { expiryDate: 'soon' } },
    };
    let userAgent: string | null = null;
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      userAgent = new Headers(init?.headers).get('User-Agent');
      const call = String(input).split('/').at(-2)!;
      if (call === 'N0DOWN') throw new Error('timeout');
      return Response.json(replies[call]);
    }) as typeof fetch;
    try {
      const callook = createCallookSource(
        'https://callook.example.org',
        'https://hamcomms.example.org',
      );
      expect(await callook.lookup('N2OPA')).toMatchObject({
        kind: 'found',
        record: { active: true, givenName: 'PARKER', familyName: 'OPERATOR' },
      });
      expect(userAgent).toBe('HamComms/2.0 (+https://hamcomms.example.org)');
      // FR-16.3: the address called and the answer, for the audit log.
      expect((await callook.lookup('N2OPA')).detail).toBe(
        'GET https://callook.example.org/N2OPA/json → VALID, PARKER Q OPERATOR, expires 01/01/2099',
      );
      expect((await callook.lookup('N0DOWN')).detail).toMatch(/→ failed \(/);
      expect(await callook.lookup('N0OLD')).toMatchObject({ record: { active: false } });
      expect(await callook.lookup('N0NONE')).toEqual({
        kind: 'not_found',
        detail: 'GET https://callook.example.org/N0NONE/json → INVALID (no such licence)',
      });
      expect((await callook.lookup('N0UPD')).kind).toBe('unavailable');
      expect((await callook.lookup('N0DOWN')).kind).toBe('unavailable');
      // NFR-3.7: nonsense is no answer, never a guess.
      expect((await callook.lookup('N0NULL')).kind).toBe('unavailable');
      expect((await callook.lookup('N0ODD')).kind).toBe('unavailable');
      expect((await callook.lookup('N0DATE')).kind).toBe('unavailable');
    } finally {
      globalThis.fetch = original;
    }
  });

  it('FR-18.5 TR-13.4 says so when the licence check can’t answer, so the request moves on', async () => {
    const down: LicenceSource = {
      name: 'callook',
      lookup: async () => ({ kind: 'unavailable', why: 'down' }),
    };
    expect(await checkLicence([down], 'N2OPA', 'Parker Operator')).toEqual({
      result: 'unavailable',
      source: null,
      licenceName: null,
      lookups: ['callook → down'],
    });
    expect(await checkLicence([], 'N2OPA', 'Parker Operator')).toMatchObject({
      result: 'unavailable',
      lookups: ['No licence sources are configured.'],
    });
    const broken: LicenceSource = {
      name: 'callook',
      lookup: () => Promise.reject(new Error('connection reset')),
    };
    expect(await checkLicence([broken], 'N2OPA', 'Parker Operator')).toMatchObject({
      result: 'unavailable',
      lookups: ['callook → failed (connection reset)'],
    });
  });
});
