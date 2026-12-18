import { createWriteStream } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import yauzl, { type Entry, type ZipFile } from 'yauzl';
import type { Database } from '../db/client.ts';
import { fccLicences } from '../db/schema/index.ts';

interface Header {
  callsign: string;
  status: string;
  expiresOn: string | null;
}

const openZip = (file: string) =>
  new Promise<ZipFile>((resolve, reject) =>
    yauzl.open(file, { lazyEntries: true, autoClose: false }, (err, zip) =>
      err || !zip ? reject(err ?? new Error('Could not open the zip file.')) : resolve(zip),
    ),
  );

async function entries(zip: ZipFile): Promise<Map<string, Entry>> {
  const found = new Map<string, Entry>();
  await new Promise<void>((resolve, reject) => {
    zip.on('entry', (entry: Entry) => {
      found.set(entry.fileName.toUpperCase(), entry);
      zip.readEntry();
    });
    zip.on('end', resolve);
    zip.on('error', reject);
    zip.readEntry();
  });
  return found;
}

/** Each pipe-separated line of a file in the zip. */
async function* lines(zip: ZipFile, entry: Entry): AsyncGenerator<string[]> {
  const stream = await new Promise<Readable>((resolve, reject) =>
    zip.openReadStream(entry, (err, s) => (err || !s ? reject(err) : resolve(s))),
  );
  for await (const line of createInterface({ input: stream, crlfDelay: Infinity }))
    if (line) yield line.split('|');
}

/** MM/DD/YYYY to YYYY-MM-DD. */
const isoDate = (value: string | undefined) => {
  const m = value?.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  return m ? `${m[3]}-${m[1]}-${m[2]}` : null;
};

/**
 * Loads the FCC's amateur licence database (`l_amat.zip`, TR-13.3) from a
 * downloaded file: active licences from HD.dat (callsign, status, expiry)
 * joined to their licensee's name in EN.dat, replacing the table in one
 * transaction. Returns how many licences were loaded.
 */
export async function loadFccZip(db: Database, file: string): Promise<number> {
  const zip = await openZip(file);
  try {
    const files = await entries(zip);
    const hd = files.get('HD.DAT');
    const en = files.get('EN.DAT');
    if (!hd || !en) throw new Error('The FCC file has no HD.dat or EN.dat.');

    // HD: record type, system id, file number, EBF, callsign, status, service, grant, expiry.
    const headers = new Map<string, Header>();
    for await (const f of lines(zip, hd)) {
      if (f[0] !== 'HD' || f[5] !== 'A' || !f[4]) continue;
      headers.set(f[1]!, { callsign: f[4].toUpperCase(), status: f[5], expiresOn: isoDate(f[8]) });
    }
    // EN: record type, system id, …, callsign (4), entity type (5), …, name (7), first (8), MI, last (10).
    const rows: (typeof fccLicences.$inferInsert)[] = [];
    const importedAt = new Date();
    for await (const f of lines(zip, en)) {
      if (f[0] !== 'EN' || f[5] !== 'L') continue;
      const header = headers.get(f[1]!);
      if (!header) continue;
      headers.delete(f[1]!);
      rows.push({
        ...header,
        firstName: f[8] || null,
        lastName: f[10] || null,
        entityName: f[7] || null,
        importedAt,
      });
    }
    if (rows.length === 0) throw new Error('The FCC file held no active licences.');
    await db.transaction(async (tx) => {
      await tx.delete(fccLicences);
      for (let i = 0; i < rows.length; i += 1000)
        await tx
          .insert(fccLicences)
          .values(rows.slice(i, i + 1000))
          .onConflictDoNothing();
    });
    return rows.length;
  } finally {
    zip.close();
  }
}

/** Downloads `l_amat.zip` and loads it (TR-13.3). */
export async function importFccLicences(
  db: Database,
  url: string,
  appUrl: string,
): Promise<number> {
  const dir = await mkdtemp(path.join(tmpdir(), 'hamcomms-fcc-'));
  const file = path.join(dir, 'l_amat.zip');
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': `HamComms/2.0 (+${appUrl})` },
      signal: AbortSignal.timeout(30 * 60_000),
    });
    if (!res.ok || !res.body) throw new Error(`The FCC download answered ${res.status}.`);
    await pipeline(Readable.fromWeb(res.body as never), createWriteStream(file));
    return await loadFccZip(db, file);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
