import { z } from 'zod';
import { callsignSchema, emailSchema, fullNameSchema } from './auth.ts';

/**
 * Parses CSV text (RFC 4180: commas, double-quoted fields with "" for a
 * quote, CRLF or LF line ends) into rows of trimmed cells. Blank lines are
 * skipped.
 */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  const input = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < input.length; i++) {
    const ch = input[i]!;
    if (quoted) {
      if (ch === '"' && input[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && input[i + 1] === '\n') i++;
      row.push(cell.trim());
      if (row.some((c) => c !== '')) rows.push(row);
      row = [];
      cell = '';
    } else cell += ch;
  }
  row.push(cell.trim());
  if (row.some((c) => c !== '')) rows.push(row);
  return rows;
}

export const IMPORT_MAX_ROWS = 500;

/** One person to import (FR-16.2). */
export const importRowSchema = z.object({
  fullName: fullNameSchema,
  email: emailSchema,
  callsign: z.union([callsignSchema, z.literal('')]).optional(),
});
export type ImportRow = z.input<typeof importRowSchema>;

/**
 * FR-16.2: rows from a CSV file with a header naming the columns: name (or
 * full name), email, and optionally callsign, in any order. Returns the rows,
 * or a problem with the file.
 */
export function importRowsFromCsv(text: string): { rows: ImportRow[] } | { problem: string } {
  const [header, ...body] = parseCsv(text);
  if (!header) return { problem: 'The file is empty.' };
  const names = header.map((h) => h.toLowerCase().replace(/[^a-z]/g, ''));
  const col = (...options: string[]) => names.findIndex((n) => options.includes(n));
  const name = col('name', 'fullname');
  const email = col('email', 'emailaddress');
  const callsign = col('callsign', 'call');
  if (name < 0 || email < 0)
    return { problem: 'The first row must name the columns, with at least Name and Email.' };
  if (body.length === 0) return { problem: 'The file has no people in it.' };
  if (body.length > IMPORT_MAX_ROWS)
    return { problem: `Import at most ${IMPORT_MAX_ROWS} people at a time.` };
  return {
    rows: body.map((r) => ({
      fullName: r[name] ?? '',
      email: r[email] ?? '',
      callsign: callsign >= 0 ? (r[callsign] ?? '') : '',
    })),
  };
}

/** What the import will do with a row (FR-16.2). */
export type ImportOutcome = 'invite' | 'member' | 'invited' | 'duplicate' | 'invalid';

export interface ImportResultRow {
  line: number;
  email: string;
  fullName: string;
  outcome: ImportOutcome;
  message: string | null;
}
