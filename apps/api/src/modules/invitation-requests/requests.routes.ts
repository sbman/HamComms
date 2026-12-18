import {
  invitationRequestDecisionSchema,
  invitationRequestSchema,
  type InvitationRequestView,
  type VouchRequest,
} from '@hamcomms/shared';
import { and, desc, eq, inArray } from 'drizzle-orm';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { requireActor } from '../../auth/auth.hooks.ts';
import { currentAgreement } from '../../auth/standing.ts';
import {
  agreementAcceptances,
  invitationRequests,
  users,
  type InvitationRequest,
} from '../../db/schema/index.ts';
import { recordAudit } from '../../lib/audit.ts';
import type { RouteDeps } from '../../lib/deps.ts';
import { authRateLimit } from '../../lib/deps.ts';
import { AppError, conflict, errorResponseSchema, notFound } from '../../lib/errors.ts';
import {
  answerVouch,
  approveRequest,
  confirmRequest,
  declineRequest,
  submitRequest,
  type RequestDeps,
} from './requests.service.ts';

const ok = z.object({ ok: z.literal(true) });
const errors = {
  400: errorResponseSchema,
  403: errorResponseSchema,
  404: errorResponseSchema,
  409: errorResponseSchema,
};

const viewSchema = z.object({
  id: z.string(),
  fullName: z.string(),
  callsign: z.string(),
  email: z.string(),
  countryCode: z.string(),
  voucherCallsign: z.string().nullable(),
  note: z.string().nullable(),
  status: z.enum(['unconfirmed', 'checking', 'vouching', 'review', 'approved', 'declined']),
  licence: z.object({
    source: z.enum(['callook', 'fcc']).nullable(),
    result: z
      .enum(['match', 'name_mismatch', 'not_found', 'inactive', 'unavailable', 'not_checked'])
      .nullable(),
    name: z.string().nullable(),
  }),
  voucher: z.object({ name: z.string(), callsign: z.string().nullable() }).nullable(),
  voucherAnswer: z.enum(['vouched', 'declined', 'too_new', 'no_answer', 'not_found']).nullable(),
  callsignTaken: z.boolean(),
  approvalMethod: z.enum(['licence', 'voucher', 'invitation', 'admin']).nullable(),
  decidedBy: z.string().nullable(),
  decidedAt: z.string().nullable(),
  declineReason: z.string().nullable(),
  createdAt: z.string(),
});

/**
 * Requests for an invitation (FR-18): the public form and its confirmation
 * link, vouching by members, and the Administrators' review queue. Deciding
 * a confirmed request runs from the job queue (`processInvitationRequest`).
 */
export const invitationRequestRoutes: FastifyPluginAsyncZod<
  RouteDeps & { requestDeps: RequestDeps }
> = async (app, { db, config, processInvitationRequest, requestDeps }) => {
  const named = async (id: string | null) => {
    if (!id) return null;
    const [u] = await db
      .select({ name: users.fullName, callsign: users.callsign })
      .from(users)
      .where(eq(users.id, id));
    return u ?? null;
  };
  async function toView(r: InvitationRequest): Promise<InvitationRequestView> {
    const [taken] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.callsign, r.callsign));
    return {
      id: r.id,
      fullName: r.fullName,
      callsign: r.callsign,
      email: r.email,
      countryCode: r.countryCode,
      voucherCallsign: r.voucherCallsign,
      note: r.note,
      status: r.status,
      licence: { source: r.licenceSource, result: r.licenceResult, name: r.licenceName },
      voucher: await named(r.voucherId),
      voucherAnswer: r.voucherAnswer,
      callsignTaken: !!taken,
      approvalMethod: r.approvalMethod,
      decidedBy: (await named(r.decidedBy))?.name ?? null,
      decidedAt: r.decidedAt?.toISOString() ?? null,
      declineReason: r.declineReason,
      createdAt: r.createdAt.toISOString(),
    };
  }

  app.get(
    '/terms',
    {
      config: { access: 'public' },
      schema: {
        tags: ['invitation-requests'],
        summary: 'The current terms of use (FR-21.2)',
        response: {
          200: z.object({ version: z.number(), body: z.string(), publishedAt: z.string() }),
          404: errorResponseSchema,
        },
      },
    },
    async () => {
      const terms = await currentAgreement(db, 'terms');
      if (!terms) throw notFound('No terms of use yet.');
      return {
        version: terms.version,
        body: terms.body,
        publishedAt: terms.publishedAt.toISOString(),
      };
    },
  );

  app.get(
    '/privacy',
    {
      config: { access: 'public' },
      schema: {
        tags: ['invitation-requests'],
        summary: 'The current privacy policy, readable by anyone (FR-21.1)',
        response: {
          200: z.object({ version: z.number(), body: z.string(), publishedAt: z.string() }),
          404: errorResponseSchema,
        },
      },
    },
    async () => {
      const policy = await currentAgreement(db, 'privacy');
      if (!policy) throw notFound('No privacy policy yet.');
      return {
        version: policy.version,
        body: policy.body,
        publishedAt: policy.publishedAt.toISOString(),
      };
    },
  );

  app.post(
    '/terms/accept',
    {
      // FR-21.2: the one change allowed while the terms are waiting.
      config: { access: 'authenticated', allowWithoutTerms: true },
      schema: {
        tags: ['invitation-requests'],
        summary: 'Accept the current terms of use, after they changed (FR-21.2)',
        body: z.object({ version: z.number().int().min(1) }),
        response: { 200: ok, 409: errorResponseSchema },
      },
    },
    async (request) => {
      const actor = requireActor(request);
      const terms = await currentAgreement(db, 'terms');
      if (!terms || terms.version !== request.body.version)
        throw new AppError(
          409,
          'TERMS_CHANGED',
          'The terms of use have changed since you opened this page. Reload it and read them again.',
        );
      await db
        .insert(agreementAcceptances)
        .values({ userId: actor.userId, agreementId: terms.id })
        .onConflictDoNothing();
      await recordAudit(db, actor, {
        action: 'accept',
        entityType: 'agreement',
        entityId: terms.id,
        label: `Terms of use, version ${terms.version}`,
      });
      return { ok: true as const };
    },
  );

  app.post(
    '/invitation-requests',
    {
      // FR-18.11: a rate limit per network address, as for signing in.
      config: { access: 'public', rateLimit: authRateLimit(config) },
      schema: {
        tags: ['invitation-requests'],
        summary:
          'Ask for an invitation; the answer is the same whether or not the address is known (FR-18.1–FR-18.3)',
        body: invitationRequestSchema,
        response: { 202: ok, 400: errorResponseSchema },
      },
    },
    async (request, reply) => {
      // FR-18.11: the trap field. Bots fill it in; the answer looks the same.
      if (!request.body.website) await submitRequest(requestDeps, request.body);
      return reply.status(202).send({ ok: true as const });
    },
  );

  app.post(
    '/invitation-requests/confirm',
    {
      config: { access: 'public', rateLimit: authRateLimit(config) },
      schema: {
        tags: ['invitation-requests'],
        summary: 'Confirm the email address of a request (FR-18.2)',
        body: z.object({ token: z.string().min(1) }),
        response: { 200: ok, 404: errorResponseSchema },
      },
    },
    async (request) => {
      const id = await confirmRequest(db, request.body.token);
      if (!id)
        throw notFound(
          'This link isn’t valid. It may have expired, or been used already. You can ask again.',
        );
      await processInvitationRequest(id);
      return { ok: true as const };
    },
  );

  app.get(
    '/vouch-requests',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['invitation-requests'],
        summary: 'Requests that named you to vouch for them (FR-18.6)',
        response: {
          200: z.object({
            requests: z.array(
              z.object({
                id: z.string(),
                fullName: z.string(),
                callsign: z.string(),
                countryCode: z.string(),
                note: z.string().nullable(),
                createdAt: z.string(),
              }),
            ),
          }),
        },
      },
    },
    async (request): Promise<{ requests: VouchRequest[] }> => {
      const actor = requireActor(request);
      const rows = await db
        .select()
        .from(invitationRequests)
        .where(
          and(
            eq(invitationRequests.voucherId, actor.userId),
            eq(invitationRequests.status, 'vouching'),
          ),
        )
        .orderBy(desc(invitationRequests.createdAt));
      return {
        requests: rows.map((r) => ({
          id: r.id,
          fullName: r.fullName,
          callsign: r.callsign,
          countryCode: r.countryCode,
          note: r.note,
          createdAt: r.createdAt.toISOString(),
        })),
      };
    },
  );

  app.post(
    '/vouch-requests/:id',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['invitation-requests'],
        summary: 'Vouch for someone, sending them an invitation, or decline (FR-18.6)',
        params: z.object({ id: z.uuid() }),
        body: z.object({ vouch: z.boolean() }),
        response: { 200: ok, ...errors },
      },
    },
    async (request) => {
      const actor = requireActor(request);
      const answered = await answerVouch(requestDeps, actor, request.params.id, request.body.vouch);
      if (!answered) throw notFound('That request no longer needs your answer.');
      return { ok: true as const };
    },
  );

  app.get(
    '/admin/invitation-requests',
    {
      config: { access: 'admin' },
      schema: {
        tags: ['invitation-requests'],
        summary: 'Requests waiting for review, or recent ones (FR-18.7)',
        querystring: z.object({ all: z.stringbool().optional() }),
        response: { 200: z.object({ requests: z.array(viewSchema) }) },
      },
    },
    async (request) => {
      const rows = await db
        .select()
        .from(invitationRequests)
        .where(
          request.query.all
            ? inArray(invitationRequests.status, [
                'checking',
                'vouching',
                'review',
                'approved',
                'declined',
              ])
            : eq(invitationRequests.status, 'review'),
        )
        .orderBy(desc(invitationRequests.createdAt))
        .limit(200);
      return { requests: await Promise.all(rows.map(toView)) };
    },
  );

  app.post(
    '/admin/invitation-requests/:id/decision',
    {
      config: { access: 'admin' },
      schema: {
        tags: ['invitation-requests'],
        summary: 'Approve a request, sending an invitation, or decline it (FR-18.7, FR-18.8)',
        params: z.object({ id: z.uuid() }),
        body: invitationRequestDecisionSchema,
        response: { 200: ok, ...errors },
      },
    },
    async (request) => {
      const actor = requireActor(request);
      const [row] = await db
        .select()
        .from(invitationRequests)
        .where(eq(invitationRequests.id, request.params.id));
      if (!row) throw notFound('Request not found.');
      if (!['review', 'vouching', 'checking'].includes(row.status))
        throw conflict('This request has already been decided.');
      const body = request.body;
      if (body.decision === 'approve') {
        const [taken] = await db
          .select({ id: users.id })
          .from(users)
          .where(eq(users.callsign, row.callsign));
        if (taken)
          throw new AppError(
            409,
            'CALLSIGN_TAKEN',
            'A member already has this callsign. Decline the request, or sort it out with them first.',
          );
        await approveRequest(requestDeps, row, 'admin', actor);
      } else await declineRequest(requestDeps, actor, row, body.reason?.trim() || null);
      return { ok: true as const };
    },
  );
};
