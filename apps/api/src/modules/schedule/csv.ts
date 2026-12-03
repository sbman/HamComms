/**
 * CSV with a UTF-8 byte-order mark (so Excel reads it as UTF-8) and every
 * value quoted. Values that a spreadsheet would run as a formula are prefixed
 * with an apostrophe (TR-8.3).
 */
export function toCsv(rows: (string | number | null | undefined)[][]): string {
  const cell = (value: string | number | null | undefined) => {
    let text = value === null || value === undefined ? '' : String(value);
    if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
    return `"${text.replaceAll('"', '""')}"`;
  };
  return `\uFEFF${rows.map((row) => row.map(cell).join(',')).join('\r\n')}\r\n`;
}
