import { describe, expect, it } from 'vitest';
import { importRowsFromCsv, parseCsv } from './csv.ts';

describe('CSV import (FR-16.2)', () => {
  it('parses quoted fields, doubled quotes, CRLF and blank lines', () => {
    expect(parseCsv('a,"b, c","say ""hi"""\r\n\r\nd,e,f\n')).toEqual([
      ['a', 'b, c', 'say "hi"'],
      ['d', 'e', 'f'],
    ]);
  });

  it('reads the columns by their header, in any order', () => {
    const result = importRowsFromCsv(
      '﻿Email,Full name,Callsign\nparker@example.org,Parker Operator,n0call\nquinn@example.org,Quinn Operator,\n',
    );
    expect(result).toEqual({
      rows: [
        { fullName: 'Parker Operator', email: 'parker@example.org', callsign: 'n0call' },
        { fullName: 'Quinn Operator', email: 'quinn@example.org', callsign: '' },
      ],
    });
  });

  it('explains a file it can’t use', () => {
    expect(importRowsFromCsv('')).toEqual({ problem: 'The file is empty.' });
    expect(importRowsFromCsv('who,where\na,b')).toHaveProperty('problem');
    expect(importRowsFromCsv('name,email\n')).toEqual({ problem: 'The file has no people in it.' });
    const big = `name,email\n${Array.from({ length: 501 }, (_, i) => `P${i},p${i}@example.org`).join('\n')}`;
    expect(importRowsFromCsv(big)).toHaveProperty('problem');
  });
});
