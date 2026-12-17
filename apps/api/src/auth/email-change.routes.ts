import {
  emailChangeConfirmSchema,
  emailChangeSchema,
  type EmailChangeStatus,
} from '@hamcomms/shared';
import { and, eq, gt, isNull, ne, sql } from 'drizzle-orm';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { emailChangeTokens, passwordResetTokens, users } from '../db/schema/index.ts';
import { emailChangeConfirmEmail, emailChangeNoticeEmail } from '../email/templates/auth-emails.ts';
import { recordAudit } from '../lib/audit.ts';
import { authRateLimit, type RouteDeps } from '../lib/deps.ts';
import { AppError, errorResponseSchema } from '../lib/errors.ts';
import { requireActor } from './auth.hooks.ts';
import { sessionResponseSchema } from './auth.schemas.ts';
import { sessionUserFor } from './auth.service.ts';
import { verifyPassword } from './passwords.ts';
import { deleteUserSessions } from './sessions.ts';
import { hashToken, randomToken } from './tokens.ts';

const EMAIL_CHANGE_HOURS = 24;

const statusSchema = z.object({
  pending: z.object({ newEmail: z.string(), expiresAt: z.string() }).nullable(),
});

const fieldError = (status: number, code: string, field: string, message: string) =>
  new AppError(status, code, message, { [field]: message });

const emailTaken = () =>
  fieldError(409, 'EMAIL_TAKEN', 'newEmail', 'Another account already uses that email address.');

const linkInvalid = () =>
  new AppError(
    400,
    'EMAIL_CHANGE_LINK_INVALID',
    'This link is invalid or has expired. Sign in and ask for the change again.',
  );

/** A unique-index clash: another account took the address meanwhile. Drizzle puts PostgreSQL's error in `cause`. */
const isUniqueViolation = (err: unknown) => {
  const e = err as { code?: string; cause?: { code?: string } } | null;
  return e?.code === '23505' || e?.cause?.code === '23505';
};

/**
 * Changing your own sign-in email (FR-7.5). The new address must be confirmed
 * with a one-time link sent to it; the current address is told, without a
 * link. Administrators can still change anyone's email directly (FR-7.6).
 */
export const emailChangeRoutes: FastifyPluginAsyncZod<RouteDeps> = async (app, deps) => {
  const { db, config, sendEmail } = deps;

  const pendingFor = async (userId: string): Promise<EmailChangeStatus> => {
    const [row] = await db
      .select()
      .from(emailChangeTokens)
      .where(
        and(
          eq(emailChangeTokens.userId, userId),
          isNull(emailChangeTokens.usedAt),
          gt(emailChangeTokens.expiresAt, new Date()),
        ),
      );
    return {
      pending: row ? { newEmail: row.newEmail, expiresAt: row.expiresAt.toISOString() } : null,
    };
  };
  const dropPending = (userId: string) =>
    db
      .delete(emailChangeTokens)
      .where(and(eq(emailChangeTokens.userId, userId), isNull(emailChangeTokens.usedAt)));

  app.get(
    '/email-change',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['auth'],
        summary: 'A sign-in email change waiting for confirmation, if any (FR-7.5)',
        response: { 200: statusSchema },
      },
    },
    async (request) => pendingFor(requireActor(request).userId),
  );

  app.post(
    '/email-change',
    {
      config: { access: 'authenticated', rateLimit: authRateLimit(config) },
      schema: {
        tags: ['auth'],
        summary: 'Ask to change your sign-in email; a link goes to the new address (FR-7.5)',
        body: emailChangeSchema,
        response: { 202: statusSchema, 400: errorResponseSchema, 409: errorResponseSchema },
      },
    },
    async (request, reply) => {
      const actor = requireActor(request);
      const { newEmail, password } = request.body;
      const [user] = await db.select().from(users).where(eq(users.id, actor.userId));
      if (!user || !(await verifyPassword(user.passwordHash, password))) {
        throw fieldError(400, 'INVALID_PASSWORD', 'password', 'Your password is incorrect.');
      }
      if (newEmail === user.email.toLowerCase()) {
        throw fieldError(400, 'SAME_EMAIL', 'newEmail', 'That is already your sign-in email.');
      }
      const [taken] = await db
        .select({ id: users.id })
        .from(users)
        .where(and(eq(sql`lower(${users.email})`, newEmail), ne(users.id, user.id)));
      if (taken) throw emailTaken();

      // One change at a time: a new request replaces any earlier link.
      await dropPending(user.id);
      const token = randomToken();
      const expiresAt = new Date(Date.now() + EMAIL_CHANGE_HOURS * 3_600_000);
      await db.insert(emailChangeTokens).values({
        userId: user.id,
        oldEmail: user.email,
        newEmail,
        tokenHash: hashToken(token),
        expiresAt,
      });
      const confirmUrl = new URL('/confirm-email', config.APP_URL);
      confirmUrl.searchParams.set('token', token);
      await sendEmail({
        to: newEmail,
        ...emailChangeConfirmEmail({
          confirmUrl: confirmUrl.toString(),
          newEmail,
          expiresInHours: EMAIL_CHANGE_HOURS,
        }),
      });
      await sendEmail({ to: user.email, ...emailChangeNoticeEmail({ newEmail }) });
      return reply.status(202).send({ pending: { newEmail, expiresAt: expiresAt.toISOString() } });
    },
  );

  app.delete(
    '/email-change',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['auth'],
        summary: 'Cancel a sign-in email change waiting for confirmation (FR-7.5)',
        response: { 200: statusSchema },
      },
    },
    async (request) => {
      await dropPending(requireActor(request).userId);
      return { pending: null };
    },
  );

  app.post(
    '/email-change/confirm',
    {
      config: { access: 'public', rateLimit: authRateLimit(config) },
      schema: {
        tags: ['auth'],
        summary: 'Confirm a new sign-in email with the link sent to it (FR-7.5)',
        body: emailChangeConfirmSchema,
        response: {
          200: sessionResponseSchema.extend({ email: z.string() }),
          400: errorResponseSchema,
          409: errorResponseSchema,
        },
      },
    },
    async (request) => {
      const tokenHash = hashToken(request.body.token);
      const user = await db
        .transaction(async (tx) => {
          const [row] = await tx
            .select({ change: emailChangeTokens, user: users })
            .from(emailChangeTokens)
            .innerJoin(users, eq(users.id, emailChangeTokens.userId))
            .where(eq(emailChangeTokens.tokenHash, tokenHash))
            .for('update');
          if (
            !row ||
            row.change.usedAt ||
            row.change.expiresAt <= new Date() ||
            row.user.deactivatedAt ||
            row.user.archivedAt ||
            // The address changed some other way since (e.g. by an Administrator).
            row.user.email !== row.change.oldEmail
          ) {
            throw linkInvalid();
          }
          const { change } = row;
          const [updated] = await tx
            .update(users)
            .set({ email: change.newEmail })
            .where(eq(users.id, change.userId))
            .returning();
          if (!updated) throw linkInvalid();
          await tx
            .update(emailChangeTokens)
            .set({ usedAt: new Date() })
            .where(eq(emailChangeTokens.id, change.id));
          // Reset links went to the old address; they stop working.
          await tx
            .delete(passwordResetTokens)
            .where(
              and(
                eq(passwordResetTokens.userId, change.userId),
                isNull(passwordResetTokens.usedAt),
              ),
            );
          await recordAudit(
            tx,
            { userId: updated.id, fullName: updated.fullName, callsign: updated.callsign },
            {
              action: 'update',
              entityType: 'user',
              entityId: updated.id,
              label: updated.fullName,
              changes: { email: [change.oldEmail, change.newEmail] },
            },
          );
          // Sessions elsewhere end; this browser stays signed in if it was this person's.
          const here = request.actor?.userId === updated.id ? request.actor.sessionId : undefined;
          await deleteUserSessions(tx, updated.id, here);
          return { updated, signedInHere: here !== undefined };
        })
        .catch((err: unknown) => {
          if (isUniqueViolation(err)) throw emailTaken();
          throw err;
        });
      return {
        email: user.updated.email,
        user: user.signedInHere ? await sessionUserFor(db, user.updated) : null,
      };
    },
  );
};
