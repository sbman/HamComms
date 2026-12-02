import {
  loginSchema,
  passwordChangeSchema,
  passwordResetConfirmSchema,
  passwordResetRequestSchema,
} from '@raceorg/shared';
import { and, eq, gt, isNull, sql } from 'drizzle-orm';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { passwordResetTokens, users } from '../db/schema/index.ts';
import { passwordResetEmail } from '../email/templates/auth-emails.ts';
import { authRateLimit, type RouteDeps } from '../lib/deps.ts';
import { AppError, errorResponseSchema } from '../lib/errors.ts';
import { requireActor } from './auth.hooks.ts';
import { okSchema, sessionResponseSchema } from './auth.schemas.ts';
import { signIn } from './auth.service.ts';
import { hashPassword, passwordProblem, verifyAgainstDummy, verifyPassword } from './passwords.ts';
import { toSessionUser } from './permissions.ts';
import { clearSessionCookies, deleteSession, deleteUserSessions } from './sessions.ts';
import { hashToken, randomToken } from './tokens.ts';

const LOCK_AFTER_FAILURES = 5;
const LOCK_MINUTES = 15;
const RESET_TOKEN_MINUTES = 60;

const invalidCredentials = () =>
  new AppError(
    401,
    'INVALID_CREDENTIALS',
    `Email or password is incorrect. After ${LOCK_AFTER_FAILURES} failed attempts, sign-in is paused for ${LOCK_MINUTES} minutes.`,
  );

const weakPassword = (message: string, field: string) =>
  new AppError(400, 'WEAK_PASSWORD', message, { [field]: message });

/** Sign-in, sign-out, the current session, and passwords (FR-2). */
export const authRoutes: FastifyPluginAsyncZod<RouteDeps> = async (app, deps) => {
  const { db, config, sendEmail, breachCheck } = deps;

  app.post(
    '/login',
    {
      config: { access: 'public', rateLimit: authRateLimit(config) },
      schema: {
        tags: ['auth'],
        summary: 'Sign in (FR-2.2)',
        body: loginSchema,
        response: {
          200: sessionResponseSchema,
          401: errorResponseSchema,
          403: errorResponseSchema,
        },
      },
    },
    async (request, reply) => {
      const { email, password } = request.body;
      const [user] = await db
        .select()
        .from(users)
        .where(eq(sql`lower(${users.email})`, email));

      // Same work whether or not the account exists, so timing doesn't reveal it.
      if (!user) {
        await verifyAgainstDummy(password);
        throw invalidCredentials();
      }
      if (user.lockedUntil && user.lockedUntil > new Date()) {
        await verifyAgainstDummy(password);
        throw invalidCredentials();
      }

      if (!(await verifyPassword(user.passwordHash, password))) {
        // TR-5.7 / NFR-2.5: temporary lockout after repeated failures.
        const failures = user.failedLoginCount + 1;
        const lock = failures >= LOCK_AFTER_FAILURES;
        await db
          .update(users)
          .set({
            failedLoginCount: lock ? 0 : failures,
            lockedUntil: lock ? new Date(Date.now() + LOCK_MINUTES * 60_000) : user.lockedUntil,
          })
          .where(eq(users.id, user.id));
        throw invalidCredentials();
      }

      if (user.deactivatedAt || user.archivedAt) {
        throw new AppError(
          403,
          'ACCOUNT_DISABLED',
          'This account has been deactivated. Contact an Administrator if you need access.',
        );
      }

      return { user: await signIn(db, config, request, reply, user) };
    },
  );

  app.post(
    '/logout',
    {
      config: { access: 'authenticated' },
      schema: { tags: ['auth'], summary: 'Sign out (FR-2.8)', response: { 200: okSchema } },
    },
    async (request, reply) => {
      await deleteSession(db, requireActor(request).sessionId);
      clearSessionCookies(reply);
      return { ok: true as const };
    },
  );

  app.get(
    '/session',
    {
      config: { access: 'public' },
      schema: {
        tags: ['auth'],
        summary: 'The signed-in user, or null',
        response: { 200: sessionResponseSchema },
      },
    },
    async (request) => ({ user: request.actor ? toSessionUser(request.actor) : null }),
  );

  app.post(
    '/password/change',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['auth'],
        summary: 'Change your password (FR-2.6)',
        body: passwordChangeSchema,
        response: { 200: sessionResponseSchema, 400: errorResponseSchema },
      },
    },
    async (request, reply) => {
      const actor = requireActor(request);
      const { currentPassword, newPassword } = request.body;
      const [user] = await db.select().from(users).where(eq(users.id, actor.userId));
      if (!user || !(await verifyPassword(user.passwordHash, currentPassword))) {
        throw new AppError(400, 'INVALID_CURRENT_PASSWORD', 'Your current password is incorrect.', {
          currentPassword: 'Your current password is incorrect.',
        });
      }
      const problem = await passwordProblem(newPassword, user, breachCheck);
      if (problem) throw weakPassword(problem, 'newPassword');

      await db
        .update(users)
        .set({ passwordHash: await hashPassword(newPassword), passwordChangedAt: new Date() })
        .where(eq(users.id, user.id));
      // TR-5.2: a password change ends every session; this one is replaced with a fresh session.
      await deleteUserSessions(db, user.id);
      return { user: await signIn(db, config, request, reply, user) };
    },
  );

  app.post(
    '/password-reset/request',
    {
      config: { access: 'public', rateLimit: authRateLimit(config) },
      schema: {
        tags: ['auth'],
        summary: 'Email a password reset link (FR-2.5)',
        body: passwordResetRequestSchema,
        response: { 202: okSchema },
      },
    },
    async (request, reply) => {
      const [user] = await db
        .select()
        .from(users)
        .where(eq(sql`lower(${users.email})`, request.body.email));

      // Always the same answer, so the form doesn't reveal which emails have accounts.
      if (user && !user.deactivatedAt && !user.archivedAt) {
        const token = randomToken();
        await db
          .delete(passwordResetTokens)
          .where(and(eq(passwordResetTokens.userId, user.id), isNull(passwordResetTokens.usedAt)));
        await db.insert(passwordResetTokens).values({
          userId: user.id,
          tokenHash: hashToken(token),
          expiresAt: new Date(Date.now() + RESET_TOKEN_MINUTES * 60_000),
        });
        const resetUrl = new URL('/reset-password', config.APP_URL);
        resetUrl.searchParams.set('token', token);
        await sendEmail({
          to: user.email,
          ...passwordResetEmail({
            resetUrl: resetUrl.toString(),
            expiresInMinutes: RESET_TOKEN_MINUTES,
          }),
        });
      }
      return reply.status(202).send({ ok: true as const });
    },
  );

  app.post(
    '/password-reset/confirm',
    {
      config: { access: 'public', rateLimit: authRateLimit(config) },
      schema: {
        tags: ['auth'],
        summary: 'Set a new password with a reset link (FR-2.5)',
        body: passwordResetConfirmSchema,
        response: { 200: okSchema, 400: errorResponseSchema },
      },
    },
    async (request) => {
      const { token, password } = request.body;
      const [reset] = await db
        .select()
        .from(passwordResetTokens)
        .where(
          and(
            eq(passwordResetTokens.tokenHash, hashToken(token)),
            isNull(passwordResetTokens.usedAt),
            gt(passwordResetTokens.expiresAt, new Date()),
          ),
        );
      const [user] = reset ? await db.select().from(users).where(eq(users.id, reset.userId)) : [];
      if (!reset || !user || user.deactivatedAt || user.archivedAt) {
        throw new AppError(
          400,
          'RESET_LINK_INVALID',
          'This reset link is invalid or has expired. Request a new one.',
        );
      }

      const problem = await passwordProblem(password, user, breachCheck);
      if (problem) throw weakPassword(problem, 'password');

      await db.transaction(async (tx) => {
        await tx
          .update(users)
          .set({
            passwordHash: await hashPassword(password),
            passwordChangedAt: new Date(),
            failedLoginCount: 0,
            lockedUntil: null,
          })
          .where(eq(users.id, user.id));
        await tx
          .update(passwordResetTokens)
          .set({ usedAt: new Date() })
          .where(eq(passwordResetTokens.id, reset.id));
      });
      await deleteUserSessions(db, user.id);
      return { ok: true as const };
    },
  );
};
