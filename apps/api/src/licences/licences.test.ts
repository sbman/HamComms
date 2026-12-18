import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import yazl from 'yazl';
import { createTestApp, resetDatabase, type TestContext } from '../../test/helpers.ts';
import { fccLicences } from '../db/schema/index.ts';
import { loadFccZip } from './fcc-import.ts';
import {
  checkLicence,
  createCallookSource,
  createFccSource,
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

  it('TR-13.4 uses the backup when the live source can’t answer, and says so when neither can', async () => {
    const down: LicenceSource = {
      name: 'callook',
      lookup: async () => ({ kind: 'unavailable', why: 'down' }),
    };
    const backup: LicenceSource = {
      name: 'fcc',
      lookup: async () => ({ kind: 'found', record: record('PARKER OPERATOR') }),
    };
    expect(await checkLicence([down, backup], 'N2OPA', 'Parker Operator')).toEqual({
      result: 'match',
      source: 'fcc',
      licenceName: 'PARKER OPERATOR',
      lookups: ['callook → down', 'fcc → found'],
    });
    expect(await checkLicence([down], 'N2OPA', 'Parker Operator')).toEqual({
      result: 'unavailable',
      source: null,
      licenceName: null,
      lookups: ['callook → down'],
    });
    const broken: LicenceSource = {
      name: 'fcc',
      lookup: () => Promise.reject(new Error('database gone')),
    };
    expect(await checkLicence([broken], 'N2OPA', 'Parker Operator')).toMatchObject({
      result: 'unavailable',
      lookups: ['fcc → failed (database gone)'],
    });
  });
});

describe('the FCC copy (TR-13.3, FR-18.5)', () => {
  let t: TestContext;
  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(async () => t.close());
  beforeEach(resetDatabase);

  /** A tiny l_amat.zip with HD.dat and EN.dat. */
  async function zipFile(): Promise<string> {
    const zip = new yazl.ZipFile();
    zip.addBuffer(
      Buffer.from(
        [
          'HD|1001|0001||N2OPA|A|HA|01/01/2020|01/01/2099|',
          'HD|1002|0002||N0EXP|E|HA|01/01/2010|01/01/2020|',
          'HD|1003|0003||N3OPB|A|HA|01/01/2020|01/01/2099|',
        ].join('\r\n'),
      ),
      'HD.dat',
    );
    zip.addBuffer(
      Buffer.from(
        [
          'EN|1001|0001||N2OPA|L|L001|OPERATOR, PARKER Q|PARKER|Q|OPERATOR|',
          'EN|1002|0002||N0EXP|L|L002|EXPIRED, ED|ED||EXPIRED|',
          'EN|1003|0003||N3OPB|L|L003|OPERATOR, QUINN|QUINN||OPERATOR|',
        ].join('\r\n'),
      ),
      'EN.dat',
    );
    zip.end();
    const chunks: Buffer[] = [];
    for await (const chunk of zip.outputStream) chunks.push(chunk as Buffer);
    const file = path.join(mkdtempSync(path.join(tmpdir(), 'hamcomms-fcc-test-')), 'l_amat.zip');
    writeFileSync(file, Buffer.concat(chunks));
    return file;
  }

  it('loads active licences with their names, and answers lookups while fresh', async () => {
    const fcc = createFccSource(t.db);
    expect(await fcc.lookup('N2OPA')).toMatchObject({
      kind: 'unavailable',
      detail: 'FCC copy → none downloaded',
    });
    expect(await loadFccZip(t.db, await zipFile())).toBe(2);
    expect(await fcc.lookup('N2OPA')).toMatchObject({
      kind: 'found',
      record: { active: true, givenName: 'PARKER', familyName: 'OPERATOR' },
    });
    expect(await fcc.lookup('N0EXP')).toMatchObject({ kind: 'not_found' });
    expect((await fcc.lookup('N2OPA')).detail).toMatch(
      /^FCC copy imported \d{4}-\d\d-\d\dT.* → found, PARKER OPERATOR, status A, expires 2099-01-01$/,
    );
    // FR-18.5: more than 7 days old, and it isn't used.
    await t.db.update(fccLicences).set({ importedAt: sql`now() - interval '8 days'` });
    expect(await fcc.lookup('N2OPA')).toMatchObject({ kind: 'unavailable' });
    expect((await fcc.lookup('N2OPA')).detail).toMatch(/→ too old to use$/);
  });
});
