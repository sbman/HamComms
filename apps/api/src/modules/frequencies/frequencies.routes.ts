import {
  CTCSS_TONES,
  FREQUENCY_KINDS,
  FREQUENCY_MODES,
  FREQUENCY_PRIORITIES,
  eventFrequencySchema,
  sortFrequencies,
  TONE_MODES,
  type EventFrequency,
  type EventFrequencyInput,
} from '@hamcomms/shared';
import { and, eq } from 'drizzle-orm';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { requireActor } from '../../auth/auth.hooks.ts';
import type { Database } from '../../db/client.ts';
import { eventFrequencies, type EventFrequencyRow } from '../../db/schema/index.ts';
import type { RouteDeps } from '../../lib/deps.ts';
import { errorResponseSchema, notFound } from '../../lib/errors.ts';
import { loadManagedEvent, loadEvent } from '../events/events.service.ts';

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
const eventParams = z.object({ id: z.uuid() });
const frequencyParams = z.object({ id: z.uuid(), frequencyId: z.uuid() });
const ok = z.object({ ok: z.literal(true) });

function toResponse(row: EventFrequencyRow): EventFrequency {
  const { eventId: _r, createdAt: _c, updatedAt: _u, ...rest } = row;
  return rest;
}

/** An event's frequencies: primary first (FR-4.12). */
export async function listFrequencies(db: Database, eventId: string): Promise<EventFrequency[]> {
  const rows = await db
    .select()
    .from(eventFrequencies)
    .where(eq(eventFrequencies.eventId, eventId));
  return sortFrequencies(rows.map(toResponse));
}

/** Columns from the form; settings that don't apply to the choices made are cleared. */
function columns(input: EventFrequencyInput) {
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

/** An event's radio frequencies (FR-4.12): everyone who can see the event reads them; event managers edit. */
export const frequencyRoutes: FastifyPluginAsyncZod<RouteDeps> = async (app, { db }) => {
  app.get(
    '/:id/frequencies',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['events'],
        summary: 'The event’s radio frequencies, primary first (FR-4.12)',
        params: eventParams,
        response: { 200: z.object({ frequencies: z.array(frequencyResponseSchema) }), ...errors },
      },
    },
    async (request) => {
      const event = await loadEvent(db, requireActor(request), request.params.id);
      return { frequencies: await listFrequencies(db, event.id) };
    },
  );

  app.post(
    '/:id/frequencies',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['events'],
        summary: 'Add a frequency (FR-4.12)',
        params: eventParams,
        body: eventFrequencySchema,
        response: { 201: z.object({ id: z.string() }), ...errors },
      },
    },
    async (request, reply) => {
      const event = await loadManagedEvent(db, requireActor(request), request.params.id);
      const [row] = await db
        .insert(eventFrequencies)
        .values({ ...columns(request.body), eventId: event.id })
        .returning({ id: eventFrequencies.id });
      return reply.status(201).send({ id: row!.id });
    },
  );

  app.put(
    '/:id/frequencies/:frequencyId',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['events'],
        summary: 'Change a frequency (FR-4.12)',
        params: frequencyParams,
        body: eventFrequencySchema,
        response: { 200: ok, ...errors },
      },
    },
    async (request) => {
      const event = await loadManagedEvent(db, requireActor(request), request.params.id);
      const updated = await db
        .update(eventFrequencies)
        .set(columns(request.body))
        .where(
          and(
            eq(eventFrequencies.id, request.params.frequencyId),
            eq(eventFrequencies.eventId, event.id),
          ),
        )
        .returning({ id: eventFrequencies.id });
      if (updated.length === 0) throw notFound('Frequency not found.');
      return { ok: true as const };
    },
  );

  app.delete(
    '/:id/frequencies/:frequencyId',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['events'],
        summary: 'Remove a frequency (FR-4.12)',
        params: frequencyParams,
        response: { 200: ok, ...errors },
      },
    },
    async (request) => {
      const event = await loadManagedEvent(db, requireActor(request), request.params.id);
      const removed = await db
        .delete(eventFrequencies)
        .where(
          and(
            eq(eventFrequencies.id, request.params.frequencyId),
            eq(eventFrequencies.eventId, event.id),
          ),
        )
        .returning({ id: eventFrequencies.id });
      if (removed.length === 0) throw notFound('Frequency not found.');
      return { ok: true as const };
    },
  );
};
