import {
  loginSchema,
  mfaLoginSchema,
  passwordChangeSchema,
  passwordResetConfirmSchema,
  passwordResetRequestSchema,
} from '@hamcomms/shared';
import { and, eq, gt, isNull, lt, or, sql } from 'drizzle-orm';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { Database } from '../db/client.ts';
import {
  mfaChallenges,
  mfaRecoveryCodes,
  emailChangeTokens,
  passwordResetTokens,
  securityKeys,
  users,
  type User,
} from '../db/schema/index.ts';
import { passwordResetEmail } from '../email/templates/auth-emails.ts';
import { authRateLimit, type RouteDeps } from '../lib/deps.ts';
import { AppError, conflict, errorResponseSchema } from '../lib/errors.ts';
import { getSettingsCached } from '../modules/settings/settings.repository.ts';
import { requireActor } from './auth.hooks.ts';
import { loginResponseSchema, okSchema, sessionResponseSchema } from './auth.schemas.ts';
import { hashRecoveryCode, isRecoveryCode, openSecret, totpStep } from './mfa.ts';
import { mfaMethods } from './mfa.service.ts';
import {
  authenticationOptions,
  credentialIdOf,
  relyingParty,
  verifyKeyUse,
  webauthnResponseSchema,
} from './security-keys.ts';
import { signIn } from './auth.service.ts';
import { hashPassword, passwordProblem, verifyAgainstDummy, verifyPassword } from './passwords.ts';
import { toSessionUser } from './permissions.ts';
import { clearSessionCookies, deleteSession, deleteUserSessions } from './sessions.ts';
import { hashToken, randomToken } from './tokens.ts';

const LOCK_AFTER_FAILURES = 5;
const MFA_CHALLENGE_MINUTES = 5;
const MFA_MAX_ATTEMPTS = 5;
const LOCK_MINUTES = 15;
const RESET_TOKEN_MINUTES = 60;

const invalidCredentials = () =>
  new AppError(
    401,
    'INVALID_CREDENTIALS',
    `Email or password is incorrect. After ${LOCK_AFTER_FAILURES} failed attempts, sign-in is paused for ${LOCK_MINUTES} minutes.`,
  );

/**
 * Checks a second-step code (FR-2.9, TR-5.8): an authenticator code not used
 * before, or an unused recovery code, which is then used up.
 */
export async function checkSecondFactor(
  db: Database,
  key: string | undefined,
  user: User,
  code: string,
): Promise<boolean> {
  if (isRecoveryCode(code)) {
    const [used] = await db
      .update(mfaRecoveryCodes)
      .set({ usedAt: new Date() })
      .where(
        and(
          eq(mfaRecoveryCodes.userId, user.id),
          eq(mfaRecoveryCodes.codeHash, hashRecoveryCode(code)),
          isNull(mfaRecoveryCodes.usedAt),
        ),
      )
      .returning({ id: mfaRecoveryCodes.id });
    return used !== undefined;
  }
  if (!user.totpSecret) return false;
  const step = totpStep(openSecret(user.totpSecret, key), code);
  if (step === null) return false;
  // Only a step later than the last one accepted, so a code works once.
  const [accepted] = await db
    .update(users)
    .set({ totpLastStep: step })
    .where(and(eq(users.id, user.id), or(isNull(users.totpLastStep), lt(users.totpLastStep, step))))
    .returning({ id: users.id });
  return accepted !== undefined;
}

const weakPassword = (message: string, field: string) =>
  new AppError(400, 'WEAK_PASSWORD', message, { [field]: message });

/** Sign-in, sign-out, the current session, and passwords (FR-2). */
export const authRoutes: FastifyPluginAsyncZod<RouteDeps> = async (app, deps) => {
  const { db, config, sendEmail, breachCheck } = deps;
  const rp = async () =>
    relyingParty(config.APP_URL, (await getSettingsCached(db)).organizationName);

  /** A sign-in waiting for its second step, if it is still usable (FR-2.9). */
  const openChallenge = async (challenge: string) => {
    const [row] = await db
      .select({ challenge: mfaChallenges, user: users })
      .from(mfaChallenges)
      .innerJoin(users, eq(users.id, mfaChallenges.userId))
      .where(eq(mfaChallenges.id, hashToken(challenge)));
    if (
      !row ||
      row.challenge.expiresAt <= new Date() ||
      row.challenge.attempts >= MFA_MAX_ATTEMPTS ||
      (row.user.lockedUntil && row.user.lockedUntil > new Date()) ||
      row.user.deactivatedAt ||
      row.user.archivedAt
    ) {
      throw new AppError(
        401,
        'MFA_CHALLENGE_EXPIRED',
        'This sign-in has expired. Enter your email and password again.',
      );
    }
    return row;
  };
  /**
   * After a new password: an email change asked for earlier (perhaps by
   * whoever the password was changed to keep out) and sign-ins waiting for
   * their second step stop working (FR-7.5, TR-5.2).
   */
  const dropPendingChanges = async (userId: string) => {
    await db
      .delete(emailChangeTokens)
      .where(and(eq(emailChangeTokens.userId, userId), isNull(emailChangeTokens.usedAt)));
    await db.delete(mfaChallenges).where(eq(mfaChallenges.userId, userId));
  };
  /**
   * Uses up one of the challenge's tries before the code is checked, in one
   * statement, so parallel guesses can't share a try.
   */
  const claimAttempt = async (id: string) => {
    const [claimed] = await db
      .update(mfaChallenges)
      .set({ attempts: sql`${mfaChallenges.attempts} + 1` })
      .where(and(eq(mfaChallenges.id, id), lt(mfaChallenges.attempts, MFA_MAX_ATTEMPTS)))
      .returning({ id: mfaChallenges.id });
    if (!claimed)
      throw new AppError(
        401,
        'MFA_CHALLENGE_EXPIRED',
        'This sign-in has expired. Enter your email and password again.',
      );
  };
  /** NFR-2.5: wrong second-step codes count towards the account's lockout, like passwords. */
  const failedAttempt = async (userId: string) => {
    await db
      .update(users)
      .set({
        failedLoginCount: sql`CASE WHEN ${users.failedLoginCount} + 1 >= ${LOCK_AFTER_FAILURES} THEN 0 ELSE ${users.failedLoginCount} + 1 END`,
        lockedUntil: sql`CASE WHEN ${users.failedLoginCount} + 1 >= ${LOCK_AFTER_FAILURES} THEN now() + make_interval(mins => ${LOCK_MINUTES}) ELSE ${users.lockedUntil} END`,
      })
      .where(eq(users.id, userId));
  };

  app.post(
    '/login',
    {
      config: { access: 'public', rateLimit: authRateLimit(config) },
      schema: {
        tags: ['auth'],
        summary: 'Sign in (FR-2.2)',
        body: loginSchema,
        response: {
          200: loginResponseSchema,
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

      const methods = await mfaMethods(db, user);
      if (methods.totp || methods.securityKey) {
        // FR-2.9: the password was right; the second step completes the sign-in.
        const challenge = randomToken();
        await db.delete(mfaChallenges).where(lt(mfaChallenges.expiresAt, new Date()));
        await db.insert(mfaChallenges).values({
          id: hashToken(challenge),
          userId: user.id,
          expiresAt: new Date(Date.now() + MFA_CHALLENGE_MINUTES * 60_000),
        });
        return { user: null, mfaChallenge: challenge, mfaMethods: methods };
      }

      return { user: await signIn(db, config, request, reply, user) };
    },
  );

  app.post(
    '/login/mfa',
    {
      config: { access: 'public', rateLimit: authRateLimit(config) },
      schema: {
        tags: ['auth'],
        summary: 'Second step of signing in: an authenticator or recovery code (FR-2.9)',
        body: mfaLoginSchema,
        response: { 200: sessionResponseSchema, 401: errorResponseSchema },
      },
    },
    async (request, reply) => {
      const { challenge, code } = request.body;
      const row = await openChallenge(challenge);
      await claimAttempt(row.challenge.id);
      if (!(await checkSecondFactor(db, config.MFA_SECRET_KEY, row.user, code))) {
        await failedAttempt(row.user.id);
        const message = 'That code isn’t right. Enter the current code from your app.';
        throw new AppError(401, 'INVALID_MFA_CODE', message, { code: message });
      }
      await db.delete(mfaChallenges).where(eq(mfaChallenges.id, row.challenge.id));
      return { user: await signIn(db, config, request, reply, row.user) };
    },
  );

  app.post(
    '/login/security-key/options',
    {
      config: { access: 'public', rateLimit: authRateLimit(config) },
      schema: {
        tags: ['auth'],
        summary: 'Second step with a security key: WebAuthn options for the browser (FR-2.9)',
        body: z.object({ challenge: z.string().min(1) }),
        response: {
          200: z.record(z.string(), z.unknown()),
          401: errorResponseSchema,
          409: errorResponseSchema,
        },
      },
    },
    async (request) => {
      const row = await openChallenge(request.body.challenge);
      const keys = await db.select().from(securityKeys).where(eq(securityKeys.userId, row.user.id));
      if (keys.length === 0) throw conflict('This account has no security keys.');
      const options = await authenticationOptions(await rp(), keys);
      await db
        .update(mfaChallenges)
        .set({ webauthnChallenge: options.challenge })
        .where(eq(mfaChallenges.id, row.challenge.id));
      return options as unknown as Record<string, unknown>;
    },
  );

  app.post(
    '/login/security-key',
    {
      config: { access: 'public', rateLimit: authRateLimit(config) },
      schema: {
        tags: ['auth'],
        summary: 'Second step with a security key: the browser’s signed answer (FR-2.9)',
        body: z.object({ challenge: z.string().min(1), response: webauthnResponseSchema }),
        response: { 200: sessionResponseSchema, 401: errorResponseSchema },
      },
    },
    async (request, reply) => {
      const { challenge, response } = request.body;
      const row = await openChallenge(challenge);
      await claimAttempt(row.challenge.id);
      // The WebAuthn challenge works once, whether or not the answer checks out.
      const [taken] = await db
        .update(mfaChallenges)
        .set({ webauthnChallenge: null })
        .where(
          and(
            eq(mfaChallenges.id, row.challenge.id),
            eq(mfaChallenges.webauthnChallenge, row.challenge.webauthnChallenge ?? ''),
          ),
        )
        .returning({ id: mfaChallenges.id });
      const [key] = await db
        .select()
        .from(securityKeys)
        .where(
          and(
            eq(securityKeys.userId, row.user.id),
            eq(securityKeys.credentialId, credentialIdOf(response)),
          ),
        );
      const counter =
        taken && key && row.challenge.webauthnChallenge
          ? await verifyKeyUse(await rp(), response, row.challenge.webauthnChallenge, key)
          : null;
      // Record the new counter only if no other sign-in used the key meanwhile.
      const [used] =
        key && counter !== null
          ? await db
              .update(securityKeys)
              .set({ counter, lastUsedAt: new Date() })
              .where(and(eq(securityKeys.id, key.id), eq(securityKeys.counter, key.counter)))
              .returning({ id: securityKeys.id })
          : [];
      if (!used) {
        await failedAttempt(row.user.id);
        throw new AppError(
          401,
          'SECURITY_KEY_INVALID',
          'That security key didn’t work. Try again, or use a code instead.',
        );
      }
      await db.delete(mfaChallenges).where(eq(mfaChallenges.id, row.challenge.id));
      return { user: await signIn(db, config, request, reply, row.user) };
    },
  );

  app.post(
    '/logout',
    {
      config: { access: 'authenticated', allowInPreview: true, allowWithoutTerms: true },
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
      await dropPendingChanges(user.id);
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
      await dropPendingChanges(user.id);
      return { ok: true as const };
    },
  );
};
