import {
  CTCSS_TONES,
  FREQUENCY_KINDS,
  FREQUENCY_MODES,
  FREQUENCY_PRIORITIES,
  raceFrequencySchema,
  sortFrequencies,
  TONE_MODES,
  type RaceFrequency,
  type RaceFrequencyInput,
} from '@raceorg/shared';
import { and, eq } from 'drizzle-orm';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { requireActor } from '../../auth/auth.hooks.ts';
import type { Database } from '../../db/client.ts';
import { raceFrequencies, type RaceFrequencyRow } from '../../db/schema/index.ts';
import type { RouteDeps } from '../../lib/deps.ts';
import { errorResponseSchema, notFound } from '../../lib/errors.ts';
import { loadManagedRace, loadRace } from '../races/races.service.ts';

export const frequencyResponseSchema = z.object({
  id: z.string(),
  name: z.string().nullable(),
  priority: z.enum(FREQUENCY_PRIORITIES),
  kind: z.enum(FREQUENCY_KINDS),
  mode: z.enum(FREQUENCY_MODES),
  frequencyHz: z.number(),
  offsetHz: z.number().nullable(),
  toneMode: z.enum(TONE_MODES),
  ctcss: z.enum(CTCSS_TONES).nullable(),
  dcsCode: z.string().nullable(),
  callsign: z.string().nullable(),
  notes: z.string().nullable(),
});
const errors = {
  400: errorResponseSchema,
  403: errorResponseSchema,
  404: errorResponseSchema,
};
const raceParams = z.object({ id: z.uuid() });
const frequencyParams = z.object({ id: z.uuid(), frequencyId: z.uuid() });
const ok = z.object({ ok: z.literal(true) });

function toResponse(row: RaceFrequencyRow): RaceFrequency {
  const { raceId: _r, createdAt: _c, updatedAt: _u, ...rest } = row;
  return rest;
}

/** A race's frequencies: primary first (FR-4.12). */
export async function listFrequencies(db: Database, raceId: string): Promise<RaceFrequency[]> {
  const rows = await db.select().from(raceFrequencies).where(eq(raceFrequencies.raceId, raceId));
  return sortFrequencies(rows.map(toResponse));
}

/** Columns from the form; settings that don't apply to the choices made are cleared. */
function columns(input: RaceFrequencyInput) {
  const tone = input.toneMode === 'tone' || input.toneMode === 'tsql';
  return {
    name: input.name,
    priority: input.priority,
    kind: input.kind,
    mode: input.mode,
    frequencyHz: input.frequency,
    offsetHz: input.kind === 'repeater' ? input.offset : null,
    toneMode: input.toneMode,
    ctcss: tone ? input.ctcss : null,
    dcsCode: input.toneMode === 'dcs' ? input.dcsCode : null,
    callsign: input.callsign,
    notes: input.notes,
  };
}

/** A race's radio frequencies (FR-4.12): everyone who can see the race reads them; race managers edit. */
export const frequencyRoutes: FastifyPluginAsyncZod<RouteDeps> = async (app, { db }) => {
  app.get(
    '/:id/frequencies',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['races'],
        summary: 'The race’s radio frequencies, primary first (FR-4.12)',
        params: raceParams,
        response: { 200: z.object({ frequencies: z.array(frequencyResponseSchema) }), ...errors },
      },
    },
    async (request) => {
      const race = await loadRace(db, requireActor(request), request.params.id);
      return { frequencies: await listFrequencies(db, race.id) };
    },
  );

  app.post(
    '/:id/frequencies',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['races'],
        summary: 'Add a frequency (FR-4.12)',
        params: raceParams,
        body: raceFrequencySchema,
        response: { 201: z.object({ id: z.string() }), ...errors },
      },
    },
    async (request, reply) => {
      const race = await loadManagedRace(db, requireActor(request), request.params.id);
      const [row] = await db
        .insert(raceFrequencies)
        .values({ ...columns(request.body), raceId: race.id })
        .returning({ id: raceFrequencies.id });
      return reply.status(201).send({ id: row!.id });
    },
  );

  app.put(
    '/:id/frequencies/:frequencyId',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['races'],
        summary: 'Change a frequency (FR-4.12)',
        params: frequencyParams,
        body: raceFrequencySchema,
        response: { 200: ok, ...errors },
      },
    },
    async (request) => {
      const race = await loadManagedRace(db, requireActor(request), request.params.id);
      const updated = await db
        .update(raceFrequencies)
        .set(columns(request.body))
        .where(
          and(
            eq(raceFrequencies.id, request.params.frequencyId),
            eq(raceFrequencies.raceId, race.id),
          ),
        )
        .returning({ id: raceFrequencies.id });
      if (updated.length === 0) throw notFound('Frequency not found.');
      return { ok: true as const };
    },
  );

  app.delete(
    '/:id/frequencies/:frequencyId',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['races'],
        summary: 'Remove a frequency (FR-4.12)',
        params: frequencyParams,
        response: { 200: ok, ...errors },
      },
    },
    async (request) => {
      const race = await loadManagedRace(db, requireActor(request), request.params.id);
      const removed = await db
        .delete(raceFrequencies)
        .where(
          and(
            eq(raceFrequencies.id, request.params.frequencyId),
            eq(raceFrequencies.raceId, race.id),
          ),
        )
        .returning({ id: raceFrequencies.id });
      if (removed.length === 0) throw notFound('Frequency not found.');
      return { ok: true as const };
    },
  );
};
