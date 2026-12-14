import {
  RACE_DOCUMENT_KINDS,
  raceContactSchema,
  raceCopySchema,
  raceDocumentSchema,
  raceSchema,
  utcToZoned,
  zonedToUtc,
} from '@raceorg/shared';
import { and, asc, eq, inArray, isNull } from 'drizzle-orm';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { requireActor } from '../../auth/auth.hooks.ts';
import { can } from '../../auth/permissions.ts';
import type { Database } from '../../db/client.ts';
import {
  files,
  raceContacts,
  raceFrequencies,
  raceRoles,
  races,
  stationGear,
  stations,
  users,
  type Race,
} from '../../db/schema/index.ts';
import { coordinatorAppointedEmail } from '../../email/templates/race-emails.ts';
import { raceUpdateEmail } from '../../email/templates/staffing-emails.ts';
import { diff, recordAudit } from '../../lib/audit.ts';
import type { RouteDeps } from '../../lib/deps.ts';
import { AppError, errorResponseSchema, forbidden, notFound } from '../../lib/errors.ts';
import { sanitizeRichText } from '../../lib/sanitize.ts';
import { getSettings } from '../settings/settings.repository.ts';
import { assignedPeople } from '../staffing/staffing.service.ts';
import {
  idParams,
  listRaces,
  loadManagedRace,
  loadRace,
  raceDetail,
  raceDetailSchema,
  raceHistoryCount,
  raceSummarySchema,
} from './races.service.ts';

const ok = z.object({ ok: z.literal(true) });
const created = z.object({ id: z.string() });
const errors = {
  400: errorResponseSchema,
  403: errorResponseSchema,
  404: errorResponseSchema,
  409: errorResponseSchema,
};
const userParams = z.object({ id: z.uuid(), userId: z.uuid() });
const contactParams = z.object({ id: z.uuid(), contactId: z.uuid() });

const onlyAdminsCancel = () =>
  new AppError(403, 'FORBIDDEN', 'Only an Administrator can cancel a race or bring it back.', {
    status: 'Only an Administrator can cancel a race or bring it back.',
  });

/** Race details that matter to assigned operators, described when they change (FR-11.6). */
function raceChanges(before: Race, after: z.output<typeof raceSchema>): string[] {
  const changes: string[] = [];
  if (before.name !== after.name) changes.push(`The race is now called ${after.name}.`);
  if (before.startDate !== after.startDate || before.endDate !== after.endDate)
    changes.push(
      after.startDate === after.endDate
        ? `The race date is now ${after.startDate}.`
        : `The race dates are now ${after.startDate} to ${after.endDate}.`,
    );
  if (before.timeZone !== after.timeZone)
    changes.push(`The race time zone is now ${after.timeZone}.`);
  if (before.venue !== after.venue) changes.push(`The venue is now ${after.venue ?? 'not given'}.`);
  if (before.status !== after.status && after.status === 'cancelled')
    changes.push('The race has been cancelled.');
  if (before.status === 'cancelled' && after.status !== 'cancelled')
    changes.push('The race is no longer cancelled.');
  return changes;
}

/** Moves a UTC instant by whole days on the race's wall clock (keeps 06:00 at 06:00). */
function shiftDays(instant: Date, days: number, timeZone: string): Date {
  const local = utcToZoned(instant, timeZone);
  const date = new Date(`${local.slice(0, 10)}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return zonedToUtc(`${date.toISOString().slice(0, 10)}${local.slice(10)}`, timeZone);
}

const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

async function nameOf(db: Database, userId: string) {
  const [u] = await db.select({ fullName: users.fullName }).from(users).where(eq(users.id, userId));
  return u?.fullName ?? userId;
}

async function requireActiveUser(db: Database, userId: string, kind: 'operator' | 'organizer') {
  const [user] = await db
    .select()
    .from(users)
    .where(
      and(
        eq(users.id, userId),
        eq(users.kind, kind),
        isNull(users.archivedAt),
        isNull(users.deactivatedAt),
      ),
    );
  if (!user)
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      kind === 'operator' ? 'Choose an active operator.' : 'Choose an active Race Organizer.',
    );
  return user;
}

/** Races (FR-4), their contacts, documents and role holders (FR-1.5–1.12). */
export const raceRoutes: FastifyPluginAsyncZod<RouteDeps> = async (
  app,
  { db, config, storage, sendEmail },
) => {
  app.get(
    '/',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['races'],
        summary: 'Races the signed-in user can see (FR-4.9)',
        response: { 200: z.object({ races: z.array(raceSummarySchema) }) },
      },
    },
    async (request) => ({ races: await listRaces(db, requireActor(request)) }),
  );

  app.post(
    '/',
    {
      config: { access: 'admin' },
      schema: {
        tags: ['races'],
        summary: 'Create a race (FR-4.1)',
        body: raceSchema,
        response: { 201: created, ...errors },
      },
    },
    async (request, reply) => {
      const [race] = await db.insert(races).values(request.body).returning({ id: races.id });
      await recordAudit(db, requireActor(request), {
        action: 'create',
        entityType: 'race',
        entityId: race!.id,
        label: request.body.name,
      });
      return reply.status(201).send({ id: race!.id });
    },
  );

  app.get(
    '/:id',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['races'],
        summary: 'Race details, contacts and role holders (FR-4.9)',
        params: idParams,
        response: { 200: z.object({ race: raceDetailSchema }), ...errors },
      },
    },
    async (request) => {
      const actor = requireActor(request);
      const race = await loadRace(db, actor, request.params.id);
      return { race: await raceDetail(db, actor, race) };
    },
  );

  app.put(
    '/:id',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['races'],
        summary: 'Change race details (FR-4.2)',
        params: idParams,
        body: raceSchema,
        response: { 200: ok, ...errors },
      },
    },
    async (request) => {
      const actor = requireActor(request);
      const race = await loadManagedRace(db, actor, request.params.id);
      // FR-4.1: cancelling is an Administrator's decision.
      const cancelling = race.status === 'cancelled' || request.body.status === 'cancelled';
      if (cancelling && race.status !== request.body.status && !can.administerRaces(actor))
        throw onlyAdminsCancel();
      await db.update(races).set(request.body).where(eq(races.id, race.id));
      await recordAudit(db, actor, {
        action: 'update',
        entityType: 'race',
        entityId: race.id,
        label: request.body.name,
        changes: diff(race, request.body, [
          'name',
          'startDate',
          'endDate',
          'timeZone',
          'venue',
          'status',
          'trackingSystem',
        ]),
      });
      // FR-11.6: tell assigned operators about changes that affect them.
      const changes = raceChanges(race, request.body);
      if (changes.length > 0)
        for (const person of await assignedPeople(db, race.id))
          await sendEmail({
            to: person.email,
            ...raceUpdateEmail({
              raceName: request.body.name,
              url: new URL(`/races/${race.id}`, config.APP_URL).toString(),
              changes,
            }),
          });
      return { ok: true as const };
    },
  );

  app.delete(
    '/:id',
    {
      config: { access: 'admin' },
      schema: {
        tags: ['races'],
        summary: 'Delete a race (FR-4.1, FR-4.11)',
        params: idParams,
        querystring: z.object({ confirm: z.stringbool().default(false) }),
        response: { 200: ok, ...errors },
      },
    },
    async (request) => {
      const actor = requireActor(request);
      const race = await loadRace(db, actor, request.params.id);
      // FR-4.11: deleting history needs confirmation; archiving keeps it.
      if ((await raceHistoryCount(db, race.id)) > 0 && !request.query.confirm)
        throw new AppError(
          409,
          'HAS_HISTORY',
          'This race has assignments or after-action reports. Archive it to keep its history, or confirm to delete it.',
        );
      const stored = await db
        .select({ key: files.storageKey })
        .from(files)
        .where(eq(files.raceId, race.id));
      await db.delete(races).where(eq(races.id, race.id));
      await recordAudit(db, actor, {
        action: 'delete',
        entityType: 'race',
        entityId: race.id,
        label: race.name,
      });
      for (const { key } of stored) await storage.delete(key);
      return { ok: true as const };
    },
  );

  app.post(
    '/:id/copy',
    {
      config: { access: 'admin' },
      schema: {
        tags: ['races'],
        summary: 'Copy a race as the start of a new one (FR-4.10)',
        params: idParams,
        body: raceCopySchema,
        response: { 201: created, ...errors },
      },
    },
    async (request, reply) => {
      const actor = requireActor(request);
      const source = await loadRace(db, actor, request.params.id);
      const days = daysBetween(source.startDate, request.body.startDate);
      const endDate = new Date(`${source.endDate}T00:00:00Z`);
      endDate.setUTCDate(endDate.getUTCDate() + days);

      const copiedFiles: string[] = [];
      try {
        const id = await db.transaction(async (tx) => {
          const [race] = await tx
            .insert(races)
            .values({
              name: request.body.name,
              startDate: request.body.startDate,
              endDate: endDate.toISOString().slice(0, 10),
              timeZone: source.timeZone,
              venue: source.venue,
              trackingSystem: source.trackingSystem,
              documentation: source.documentation,
              guidelines: source.guidelines,
            })
            .returning({ id: races.id });
          const raceId = race!.id;

          const contacts = await tx
            .select()
            .from(raceContacts)
            .where(eq(raceContacts.raceId, source.id));
          if (contacts.length > 0)
            await tx.insert(raceContacts).values(
              contacts.map(({ name, phone, email, notes }) => ({
                raceId,
                name,
                phone,
                email,
                notes,
              })),
            );

          const frequencies = await tx
            .select()
            .from(raceFrequencies)
            .where(eq(raceFrequencies.raceId, source.id));
          if (frequencies.length > 0)
            await tx.insert(raceFrequencies).values(
              frequencies.map(({ id: _, createdAt: _c, updatedAt: _u, ...f }) => ({
                ...f,
                raceId,
              })),
            );

          const sourceStations = await tx
            .select()
            .from(stations)
            .where(eq(stations.raceId, source.id));
          const gear = sourceStations.length
            ? await tx
                .select()
                .from(stationGear)
                .where(
                  inArray(
                    stationGear.stationId,
                    sourceStations.map((s) => s.id),
                  ),
                )
            : [];
          for (const station of sourceStations) {
            const [copy] = await tx
              .insert(stations)
              .values({
                raceId,
                number: station.number,
                name: station.name,
                location: station.location,
                latitude: station.latitude,
                longitude: station.longitude,
                opensAt: shiftDays(station.opensAt, days, source.timeZone),
                closesAt: shiftDays(station.closesAt, days, source.timeZone),
                slots: station.slots,
                notes: station.notes,
                isNetControl: station.isNetControl,
              })
              .returning({ id: stations.id });
            const items = gear.filter((g) => g.stationId === station.id);
            if (items.length > 0)
              await tx.insert(stationGear).values(
                items.map(({ categoryId, quantity, notes, sortOrder }) => ({
                  stationId: copy!.id,
                  categoryId,
                  quantity,
                  notes,
                  sortOrder,
                })),
              );
          }

          // Attachments get their own copy, so deleting one race's file leaves the other's.
          // Documentation files only; after-action report attachments stay with their race.
          const sourceFiles = await tx
            .select()
            .from(files)
            .where(and(eq(files.raceId, source.id), isNull(files.reportId)));
          for (const file of sourceFiles) {
            const extension = file.storageKey.split('.').at(1);
            const stored = await storage.put(await storage.get(file.storageKey), { extension });
            copiedFiles.push(stored.key);
            await tx.insert(files).values({
              raceId,
              uploadedBy: actor.userId,
              originalName: file.originalName,
              contentType: file.contentType,
              sizeBytes: stored.sizeBytes,
              storageKey: stored.key,
            });
          }
          await recordAudit(tx, actor, {
            action: 'create',
            entityType: 'race',
            entityId: raceId,
            label: request.body.name,
            changes: { copiedFrom: source.name },
          });
          return raceId;
        });
        return await reply.status(201).send({ id });
      } catch (err) {
        for (const key of copiedFiles) await storage.delete(key);
        throw err;
      }
    },
  );

  // Documentation and guidelines (FR-4.7, FR-4.8).
  app.get(
    '/:id/documents',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['races'],
        summary: 'Race documentation and guidelines (FR-4.7–4.9)',
        params: idParams,
        response: {
          200: z.object({ documentation: z.string(), guidelines: z.string() }),
          ...errors,
        },
      },
    },
    async (request) => {
      const race = await loadRace(db, requireActor(request), request.params.id);
      return { documentation: race.documentation, guidelines: race.guidelines };
    },
  );

  app.put(
    '/:id/documents/:kind',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['races'],
        summary: 'Change the documentation or guidelines (FR-4.7, FR-4.8, TR-5.15)',
        params: z.object({ id: z.uuid(), kind: z.enum(RACE_DOCUMENT_KINDS) }),
        body: raceDocumentSchema,
        response: { 200: z.object({ html: z.string() }), ...errors },
      },
    },
    async (request) => {
      const race = await loadManagedRace(db, requireActor(request), request.params.id);
      const html = sanitizeRichText(request.body.html);
      await db
        .update(races)
        .set({ [request.params.kind]: html })
        .where(eq(races.id, race.id));
      return { html };
    },
  );

  // Race organizer contacts (FR-4.5).
  async function checkContactUser(userId: string | null) {
    if (userId) await requireActiveUser(db, userId, 'organizer');
  }

  app.post(
    '/:id/contacts',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['races'],
        summary: 'Add a race organizer contact (FR-4.5)',
        params: idParams,
        body: raceContactSchema,
        response: { 201: created, ...errors },
      },
    },
    async (request, reply) => {
      const race = await loadManagedRace(db, requireActor(request), request.params.id);
      await checkContactUser(request.body.userId);
      const [contact] = await db
        .insert(raceContacts)
        .values({ ...request.body, raceId: race.id })
        .returning({ id: raceContacts.id });
      return reply.status(201).send({ id: contact!.id });
    },
  );

  app.put(
    '/:id/contacts/:contactId',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['races'],
        summary: 'Change a race organizer contact (FR-4.5)',
        params: contactParams,
        body: raceContactSchema,
        response: { 200: ok, ...errors },
      },
    },
    async (request) => {
      const race = await loadManagedRace(db, requireActor(request), request.params.id);
      await checkContactUser(request.body.userId);
      const updated = await db
        .update(raceContacts)
        .set(request.body)
        .where(and(eq(raceContacts.id, request.params.contactId), eq(raceContacts.raceId, race.id)))
        .returning({ id: raceContacts.id });
      if (updated.length === 0) throw notFound('Contact not found.');
      return { ok: true as const };
    },
  );

  app.delete(
    '/:id/contacts/:contactId',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['races'],
        summary: 'Remove a race organizer contact (FR-4.5)',
        params: contactParams,
        response: { 200: ok, ...errors },
      },
    },
    async (request) => {
      const race = await loadManagedRace(db, requireActor(request), request.params.id);
      const removed = await db
        .delete(raceContacts)
        .where(and(eq(raceContacts.id, request.params.contactId), eq(raceContacts.raceId, race.id)))
        .returning({ id: raceContacts.id });
      if (removed.length === 0) throw notFound('Contact not found.');
      return { ok: true as const };
    },
  );

  // Race Coordinators (FR-1.5, FR-1.12): appointed by Administrators.
  app.put(
    '/:id/coordinators/:userId',
    {
      config: { access: 'admin' },
      schema: {
        tags: ['races'],
        summary: 'Make an operator a Race Coordinator for this race (FR-1.5, FR-1.12)',
        params: userParams,
        response: { 200: ok, ...errors },
      },
    },
    async (request) => {
      const race = await loadRace(db, requireActor(request), request.params.id, { write: true });
      const user = await requireActiveUser(db, request.params.userId, 'operator');
      const added = await db
        .insert(raceRoles)
        .values({ userId: user.id, raceId: race.id, role: 'coordinator' })
        .onConflictDoNothing()
        .returning({ userId: raceRoles.userId });
      if (added.length > 0)
        await recordAudit(db, requireActor(request), {
          action: 'update',
          entityType: 'race',
          entityId: race.id,
          label: race.name,
          changes: { coordinatorAdded: user.fullName },
        });
      // FR-1.12: tell them their contact details will be visible to the race's organizers.
      if (added.length > 0) {
        const { organizationName } = await getSettings(db);
        await sendEmail({
          to: user.email,
          ...coordinatorAppointedEmail({
            organizationName,
            raceName: race.name,
            raceUrl: new URL(`/races/${race.id}`, config.APP_URL).toString(),
          }),
        });
      }
      return { ok: true as const };
    },
  );

  app.delete(
    '/:id/coordinators/:userId',
    {
      config: { access: 'admin' },
      schema: {
        tags: ['races'],
        summary: 'Remove a Race Coordinator from this race (FR-1.5)',
        params: userParams,
        response: { 200: ok, ...errors },
      },
    },
    async (request) => {
      const actor = requireActor(request);
      const race = await loadRace(db, actor, request.params.id, { write: true });
      const removed = await db
        .delete(raceRoles)
        .where(
          and(
            eq(raceRoles.raceId, race.id),
            eq(raceRoles.userId, request.params.userId),
            eq(raceRoles.role, 'coordinator'),
          ),
        )
        .returning({ userId: raceRoles.userId });
      if (removed.length > 0)
        await recordAudit(db, actor, {
          action: 'update',
          entityType: 'race',
          entityId: race.id,
          label: race.name,
          changes: { coordinatorRemoved: await nameOf(db, request.params.userId) },
        });
      return { ok: true as const };
    },
  );

  // Race Organizer accounts (FR-1.8, FR-3.11): linked by Administrators and the race's Coordinators.
  async function loadRaceForOrganizers(
    request: Parameters<typeof requireActor>[0],
    id: string,
    write = true,
  ) {
    const actor = requireActor(request);
    const race = await loadRace(db, actor, id, { write });
    if (!can.linkOrganizers(actor, race.id)) throw forbidden();
    return race;
  }

  app.get(
    '/:id/organizer-accounts',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['races'],
        summary: 'Race Organizer accounts that can be linked to this race (FR-3.11)',
        params: idParams,
        response: {
          200: z.object({
            accounts: z.array(
              z.object({ id: z.string(), fullName: z.string(), email: z.string() }),
            ),
          }),
          ...errors,
        },
      },
    },
    async (request) => {
      await loadRaceForOrganizers(request, request.params.id, false);
      const accounts = await db
        .select({ id: users.id, fullName: users.fullName, email: users.email })
        .from(users)
        .where(
          and(eq(users.kind, 'organizer'), isNull(users.archivedAt), isNull(users.deactivatedAt)),
        )
        .orderBy(asc(users.fullName));
      return { accounts };
    },
  );

  app.put(
    '/:id/organizers/:userId',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['races'],
        summary: 'Link a Race Organizer account to this race (FR-1.8, FR-3.11)',
        params: userParams,
        response: { 200: ok, ...errors },
      },
    },
    async (request) => {
      const race = await loadRaceForOrganizers(request, request.params.id);
      const user = await requireActiveUser(db, request.params.userId, 'organizer');
      const added = await db
        .insert(raceRoles)
        .values({ userId: user.id, raceId: race.id, role: 'organizer' })
        .onConflictDoNothing()
        .returning({ userId: raceRoles.userId });
      if (added.length > 0)
        await recordAudit(db, requireActor(request), {
          action: 'update',
          entityType: 'race',
          entityId: race.id,
          label: race.name,
          changes: { organizerLinked: user.fullName },
        });
      return { ok: true as const };
    },
  );

  app.delete(
    '/:id/organizers/:userId',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['races'],
        summary: 'Unlink a Race Organizer account from this race (FR-1.8, FR-3.11)',
        params: userParams,
        response: { 200: ok, ...errors },
      },
    },
    async (request) => {
      const race = await loadRaceForOrganizers(request, request.params.id);
      const removed = await db
        .delete(raceRoles)
        .where(
          and(
            eq(raceRoles.raceId, race.id),
            eq(raceRoles.userId, request.params.userId),
            eq(raceRoles.role, 'organizer'),
          ),
        )
        .returning({ userId: raceRoles.userId });
      if (removed.length > 0)
        await recordAudit(db, requireActor(request), {
          action: 'update',
          entityType: 'race',
          entityId: race.id,
          label: race.name,
          changes: { organizerUnlinked: await nameOf(db, request.params.userId) },
        });
      return { ok: true as const };
    },
  );
};
