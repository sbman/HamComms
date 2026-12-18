import { and, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { DbOrTx } from '../db/client.ts';
import { fccLicences } from '../db/schema/index.ts';

/** A licence as a source reports it (TR-13.2). */
export interface LicenceRecord {
  callsign: string;
  /** Valid and unexpired. */
  active: boolean;
  givenName: string | null;
  familyName: string | null;
  /** A club or other entity, not a person: never matches a person's name (FR-17.20). */
  entity?: boolean;
  /** The name as one line, for display and for entities without parts. */
  fullName: string;
}

/**
 * A source's answer. `detail` says what was asked and what came back (the
 * address called, or the FCC copy's import date), for the audit log.
 */
export type LicenceAnswer = { detail?: string } & (
  | { kind: 'found'; record: LicenceRecord }
  | { kind: 'not_found' }
  | { kind: 'unavailable'; why: string }
);

/** Somewhere to look U.S. licences up (TR-13.1, TR-13.3); tests use fakes. */
export interface LicenceSource {
  name: 'callook' | 'fcc';
  lookup(callsign: string): Promise<LicenceAnswer>;
}

const SUFFIXES = new Set(['jr', 'sr', 'ii', 'iii', 'iv', 'v']);

/** Lower case, without accents or punctuation, as words. */
export function nameWords(name: string): string[] {
  return name
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
    .replace(/-/g, ' ')
    .split(/\s+/)
    .filter((w) => w && !SUFFIXES.has(w));
}

/**
 * TR-13.2: the family name must match, and the given name or its initial,
 * ignoring case, accents and punctuation. The request's full name is read as
 * given names then the family name.
 */
export function namesMatch(requested: string, licence: LicenceRecord): boolean {
  // A club's licence can't be claimed by matching words of the club's name.
  if (licence.entity) return false;
  const asked = nameWords(requested);
  if (asked.length < 2) return false;
  const askedFamily = asked.at(-1)!;
  const askedGiven = asked[0]!;
  const words = nameWords(licence.fullName);
  const family = licence.familyName ? nameWords(licence.familyName).join(' ') : words.at(-1);
  const given = licence.givenName ? nameWords(licence.givenName)[0] : words[0];
  if (!family || !given) return false;
  // A double family name ("Garcia Lopez") matches its last word too.
  const familyOk = family === askedFamily || family.split(' ').at(-1) === askedFamily;
  const givenOk =
    given === askedGiven ||
    (given.length === 1 && askedGiven.startsWith(given)) ||
    (askedGiven.length === 1 && given.startsWith(askedGiven));
  return familyOk && givenOk;
}

/** The parts of callook.info's reply we use; anything else counts as no answer (NFR-3.7). */
const callookReply = z.object({
  status: z.string().max(40),
  type: z.string().max(40).optional(),
  name: z.string().max(200).optional(),
  otherInfo: z.object({ expiryDate: z.string().max(40).optional() }).optional(),
});
type CallookReply = z.infer<typeof callookReply>;

/**
 * callook.info's JSON (TR-13.1): VALID, INVALID or UPDATING. Names come as
 * one line, "GIVEN M FAMILY". 10-second timeout, identifying User-Agent.
 */
export function createCallookSource(baseUrl: string, appUrl: string): LicenceSource {
  return {
    name: 'callook',
    async lookup(callsign) {
      const url = new URL(`/${encodeURIComponent(callsign)}/json`, baseUrl).toString();
      const asked = `GET ${url}`;
      let reply: CallookReply;
      try {
        const res = await fetch(url, {
          headers: { 'User-Agent': `HamComms/2.0 (+${appUrl})`, Accept: 'application/json' },
          signal: AbortSignal.timeout(10_000),
        });
        if (!res.ok) {
          const why = `callook.info answered ${res.status}`;
          return { kind: 'unavailable', why, detail: `${asked} → HTTP ${res.status}` };
        }
        const parsed = callookReply.safeParse(await res.json());
        if (!parsed.success)
          return {
            kind: 'unavailable',
            why: 'callook.info sent an unexpected reply',
            detail: `${asked} → unexpected reply`,
          };
        reply = parsed.data;
      } catch (err) {
        const why = err instanceof Error && err.name === 'TimeoutError' ? 'timed out' : String(err);
        return {
          kind: 'unavailable',
          why: `callook.info failed: ${why}`,
          detail: `${asked} → failed (${why})`,
        };
      }
      if (reply.status === 'INVALID')
        return { kind: 'not_found', detail: `${asked} → INVALID (no such licence)` };
      if (reply.status !== 'VALID')
        return {
          kind: 'unavailable',
          why: `callook.info: ${reply.status}`,
          detail: `${asked} → ${reply.status ?? 'unexpected reply'}`,
        };
      const expiry = reply.otherInfo?.expiryDate;
      const expiresAt = expiry ? Date.parse(expiry) : null;
      if (expiresAt !== null && Number.isNaN(expiresAt))
        return {
          kind: 'unavailable',
          why: 'callook.info sent an unreadable expiry date',
          detail: `${asked} → VALID, unreadable expiry date "${expiry}"`,
        };
      const expired = expiresAt !== null && expiresAt < Date.now();
      const fullName = (reply.name ?? '').trim();
      const words = fullName.split(/\s+/).filter(Boolean);
      return {
        detail: `${asked} → VALID, ${fullName || 'no name'}${expiry ? `, expires ${expiry}` : ''}`,
        kind: 'found',
        record: {
          callsign,
          active: !expired,
          ...(reply.type === 'CLUB' ? { entity: true } : {}),
          givenName: reply.type === 'CLUB' ? null : (words[0] ?? null),
          familyName: reply.type === 'CLUB' ? null : (words.at(-1) ?? null),
          fullName,
        },
      };
    },
  };
}

/** The FCC copy is used only when it is this fresh (FR-18.5). */
const FCC_MAX_AGE_DAYS = 7;

/** The weekly FCC copy (TR-13.3): unavailable when empty or older than 7 days. */
export function createFccSource(db: DbOrTx): LicenceSource {
  return {
    name: 'fcc',
    async lookup(callsign) {
      const [copy] = await db
        .select({ importedAt: sql<Date | null>`max(${fccLicences.importedAt})` })
        .from(fccLicences);
      const importedAt = copy?.importedAt ? new Date(copy.importedAt) : null;
      if (!importedAt || importedAt.getTime() < Date.now() - FCC_MAX_AGE_DAYS * 86_400_000)
        return {
          kind: 'unavailable',
          why: 'The FCC copy is missing or more than 7 days old.',
          detail: importedAt
            ? `FCC copy imported ${importedAt.toISOString()} → too old to use`
            : 'FCC copy → none downloaded',
        };
      const asked = `FCC copy imported ${importedAt.toISOString()}`;
      const [row] = await db
        .select()
        .from(fccLicences)
        .where(and(eq(fccLicences.callsign, callsign)));
      if (!row) return { kind: 'not_found', detail: `${asked} → not found` };
      const expired = row.expiresOn ? Date.parse(row.expiresOn) < Date.now() : false;
      const fullName =
        [row.firstName, row.lastName].filter(Boolean).join(' ') || row.entityName || '';
      return {
        detail: `${asked} → found, ${fullName || 'no name'}, status ${row.status}${row.expiresOn ? `, expires ${row.expiresOn}` : ''}`,
        kind: 'found',
        record: {
          callsign,
          active: row.status === 'A' && !expired,
          ...(!row.firstName || !row.lastName ? { entity: true } : {}),
          givenName: row.firstName,
          familyName: row.lastName,
          fullName,
        },
      };
    },
  };
}

export interface LicenceCheck {
  result: 'match' | 'name_mismatch' | 'not_found' | 'inactive' | 'unavailable';
  source: 'callook' | 'fcc' | null;
  licenceName: string | null;
  /** What each source was asked and answered, in order, for the audit log. */
  lookups: string[];
}

/**
 * FR-18.4, FR-18.5, TR-13.4: ask the live source; when it can't answer, the
 * backup; when neither can, the request goes on to vouching or review.
 */
export async function checkLicence(
  sources: LicenceSource[],
  callsign: string,
  fullName: string,
): Promise<LicenceCheck> {
  const lookups: string[] = [];
  for (const source of sources) {
    // A source that fails unexpectedly counts as one that couldn't answer (NFR-3.7).
    const answer: LicenceAnswer = await source.lookup(callsign).catch((err: unknown) => ({
      kind: 'unavailable' as const,
      why: `failed (${err instanceof Error ? err.message : String(err)})`,
    }));
    lookups.push(
      answer.detail ??
        `${source.name} → ${answer.kind === 'unavailable' ? answer.why : answer.kind}`,
    );
    if (answer.kind === 'unavailable') continue;
    if (answer.kind === 'not_found')
      return { result: 'not_found', source: source.name, licenceName: null, lookups };
    const { record } = answer;
    if (!record.active)
      return { result: 'inactive', source: source.name, licenceName: record.fullName, lookups };
    return {
      result: namesMatch(fullName, record) ? 'match' : 'name_mismatch',
      source: source.name,
      licenceName: record.fullName,
      lookups,
    };
  }
  if (sources.length === 0) lookups.push('No licence sources are configured.');
  return { result: 'unavailable', source: null, licenceName: null, lookups };
}
