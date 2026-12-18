import {
  mfaEnableSchema,
  mfaPasswordSchema,
  securityKeyNameSchema,
  type MfaSetup,
  type MfaStatus,
} from '@hamcomms/shared';
import { and, asc, count, eq, isNull } from 'drizzle-orm';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { mfaRecoveryCodes, securityKeys, sessions, users, type User } from '../db/schema/index.ts';
import { recordAudit } from '../lib/audit.ts';
import type { RouteDeps } from '../lib/deps.ts';
import { AppError, conflict, errorResponseSchema, notFound } from '../lib/errors.ts';
import { getSettingsCached } from '../modules/settings/settings.repository.ts';
import { requireActor } from './auth.hooks.ts';
import { okSchema } from './auth.schemas.ts';
import { newTotpSecret, openSecret, otpauthUrl, qrCodePath, sealSecret, totpStep } from './mfa.ts';
import {
  hasSecondFactor,
  mfaMethods,
  ownKey,
  removeCodesIfOff,
  replaceRecoveryCodes,
} from './mfa.service.ts';
import { verifyPassword } from './passwords.ts';
import {
  registrationOptions,
  relyingParty,
  verifyNewKey,
  WEBAUTHN_CHALLENGE_MS,
  webauthnResponseSchema,
} from './security-keys.ts';

const keySchema = z.object({
  id: z.string(),
  name: z.string(),
  createdAt: z.string(),
  lastUsedAt: z.string().nullable(),
});
const statusSchema = z.object({
  enabled: z.boolean(),
  totp: z.boolean(),
  securityKeys: z.array(keySchema),
  recoveryCodesLeft: z.number(),
  required: z.boolean(),
});
/** New recovery codes, shown once; empty when two-step sign-in was already on. */
const codesSchema = z.object({ recoveryCodes: z.array(z.string()) });
const errors = { 400: errorResponseSchema, 409: errorResponseSchema };

/** Two-step sign-in for your own account: authenticator app and security keys (FR-2.9, TR-5.8). */
export const mfaRoutes: FastifyPluginAsyncZod<RouteDeps> = async (app, { db, config }) => {
  const key = config.MFA_SECRET_KEY;
  const rp = async () =>
    relyingParty(config.APP_URL, (await getSettingsCached(db)).organizationName);

  const me = async (userId: string): Promise<User> => {
    const [user] = await db.select().from(users).where(eq(users.id, userId));
    if (!user) throw new AppError(401, 'UNAUTHENTICATED', 'Please sign in to continue.');
    return user;
  };
  const checkPassword = async (user: User, password: string) => {
    if (!(await verifyPassword(user.passwordHash, password))) {
      const message = 'Your password is incorrect.';
      throw new AppError(400, 'INVALID_PASSWORD', message, { password: message });
    }
  };
  /** This session's key-adding challenge, if still valid; cleared so it works once. */
  const takeChallenge = (sessionId: string) =>
    db.transaction(async (tx) => {
      const [row] = await tx
        .select({
          challenge: sessions.webauthnChallenge,
          expiresAt: sessions.webauthnChallengeExpiresAt,
        })
        .from(sessions)
        .where(eq(sessions.id, sessionId))
        .for('update');
      if (!row?.challenge) return null;
      await tx
        .update(sessions)
        .set({ webauthnChallenge: null, webauthnChallengeExpiresAt: null })
        .where(eq(sessions.id, sessionId));
      return row.expiresAt && row.expiresAt > new Date() ? row.challenge : null;
    });

  /** FR-2.9: Administrators and Event Administrators can't remove their last method. */
  const checkNotLast = (user: User, remaining: boolean) => {
    if ((user.isAdmin || user.isEventAdmin) && !remaining) {
      throw conflict(
        'Administrators and Event Administrators must use two-step sign-in. Add another method first, or give up the role.',
      );
    }
  };

  app.get(
    '/mfa',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['auth'],
        summary: 'Your two-step sign-in status (FR-2.9)',
        response: { 200: statusSchema },
      },
    },
    async (request): Promise<MfaStatus> => {
      const user = await me(requireActor(request).userId);
      const [left] = await db
        .select({ n: count() })
        .from(mfaRecoveryCodes)
        .where(and(eq(mfaRecoveryCodes.userId, user.id), isNull(mfaRecoveryCodes.usedAt)));
      const keys = await db
        .select()
        .from(securityKeys)
        .where(eq(securityKeys.userId, user.id))
        .orderBy(asc(securityKeys.createdAt));
      const totp = user.totpEnabledAt !== null;
      return {
        enabled: totp || keys.length > 0,
        totp,
        securityKeys: keys.map((k) => ({
          id: k.id,
          name: k.name,
          createdAt: k.createdAt.toISOString(),
          lastUsedAt: k.lastUsedAt?.toISOString() ?? null,
        })),
        recoveryCodesLeft: left?.n ?? 0,
        required: user.isAdmin || user.isEventAdmin,
      };
    },
  );

  app.post(
    '/mfa/setup',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['auth'],
        summary:
          'Start setting up an authenticator app, with your password: a new secret and QR code (FR-2.9)',
        body: mfaPasswordSchema,
        response: {
          200: z.object({
            secret: z.string(),
            otpauthUrl: z.string(),
            qr: z.object({ size: z.number(), path: z.string() }),
          }),
          ...errors,
        },
      },
    },
    async (request): Promise<MfaSetup> => {
      const user = await me(requireActor(request).userId);
      if (user.totpEnabledAt) throw conflict('An authenticator app is already set up.');
      // Adding a way to sign in needs the password, like removing one.
      await checkPassword(user, request.body.password);
      const secret = newTotpSecret();
      await db
        .update(users)
        .set({ totpPendingSecret: sealSecret(secret, key) })
        .where(eq(users.id, user.id));
      const { organizationName } = await getSettingsCached(db);
      const url = otpauthUrl(secret, user.email, organizationName);
      return { secret, otpauthUrl: url, qr: qrCodePath(url) };
    },
  );

  app.post(
    '/mfa/enable',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['auth'],
        summary: 'Confirm the authenticator app with a code from it (FR-2.9)',
        body: mfaEnableSchema,
        response: { 200: codesSchema, ...errors },
      },
    },
    async (request) => {
      const actor = requireActor(request);
      const user = await me(actor.userId);
      if (user.totpEnabledAt) throw conflict('An authenticator app is already set up.');
      if (!user.totpPendingSecret) throw conflict('Start the setup again.');
      const step = totpStep(openSecret(user.totpPendingSecret, key), request.body.code);
      if (step === null) {
        const message = 'That code isn’t right. Check the time on your phone and try again.';
        throw new AppError(400, 'INVALID_MFA_CODE', message, { code: message });
      }
      const wasOn = await hasSecondFactor(db, user);
      const recoveryCodes = await db.transaction(async (tx) => {
        await tx
          .update(users)
          .set({
            totpSecret: user.totpPendingSecret,
            totpPendingSecret: null,
            totpEnabledAt: new Date(),
            totpLastStep: step,
          })
          .where(eq(users.id, user.id));
        await recordAudit(tx, actor, {
          action: 'update',
          entityType: 'user',
          entityId: user.id,
          label: user.fullName,
          changes: {
            authenticatorApp: [false, true],
            ...(wasOn ? {} : { twoStepSignIn: [false, true] }),
          },
        });
        return wasOn ? [] : replaceRecoveryCodes(tx, user.id);
      });
      return { recoveryCodes };
    },
  );

  app.post(
    '/mfa/disable',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['auth'],
        summary:
          'Remove the authenticator app; with no security keys, two-step sign-in ends (FR-2.9)',
        body: mfaPasswordSchema,
        response: { 200: okSchema, ...errors },
      },
    },
    async (request) => {
      const actor = requireActor(request);
      const user = await me(actor.userId);
      await checkPassword(user, request.body.password);
      if (!user.totpEnabledAt) throw conflict('No authenticator app is set up.');
      checkNotLast(user, (await mfaMethods(db, user)).securityKey);
      await db.transaction(async (tx) => {
        await tx
          .update(users)
          .set({
            totpSecret: null,
            totpPendingSecret: null,
            totpEnabledAt: null,
            totpLastStep: null,
          })
          .where(eq(users.id, user.id));
        const off = await removeCodesIfOff(tx, user.id);
        await recordAudit(tx, actor, {
          action: 'update',
          entityType: 'user',
          entityId: user.id,
          label: user.fullName,
          changes: {
            authenticatorApp: [true, false],
            ...(off && { twoStepSignIn: [true, false] }),
          },
        });
      });
      return { ok: true as const };
    },
  );

  app.post(
    '/mfa/recovery-codes',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['auth'],
        summary: 'Replace your recovery codes (TR-5.8)',
        body: mfaPasswordSchema,
        response: { 200: codesSchema, ...errors },
      },
    },
    async (request) => {
      const user = await me(requireActor(request).userId);
      await checkPassword(user, request.body.password);
      if (!(await hasSecondFactor(db, user))) throw conflict('Two-step sign-in is off.');
      return { recoveryCodes: await replaceRecoveryCodes(db, user.id) };
    },
  );

  app.post(
    '/mfa/security-keys/options',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['auth'],
        summary:
          'Start adding a security key, with your password: WebAuthn options for the browser (FR-2.9)',
        body: mfaPasswordSchema,
        response: { 200: z.record(z.string(), z.unknown()), ...errors },
      },
    },
    async (request) => {
      const actor = requireActor(request);
      const user = await me(actor.userId);
      await checkPassword(user, request.body.password);
      const existing = await db.select().from(securityKeys).where(eq(securityKeys.userId, user.id));
      const options = await registrationOptions(await rp(), user, existing);
      // The challenge belongs to this session and works once, for a few minutes.
      await db
        .update(sessions)
        .set({
          webauthnChallenge: options.challenge,
          webauthnChallengeExpiresAt: new Date(Date.now() + WEBAUTHN_CHALLENGE_MS),
        })
        .where(eq(sessions.id, actor.sessionId));
      return options as unknown as Record<string, unknown>;
    },
  );

  app.post(
    '/mfa/security-keys',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['auth'],
        summary: 'Finish adding a security key with the browser’s answer (FR-2.9)',
        body: z.object({ name: securityKeyNameSchema, response: webauthnResponseSchema }),
        response: { 200: codesSchema.extend({ key: keySchema }), ...errors },
      },
    },
    async (request) => {
      const actor = requireActor(request);
      const user = await me(actor.userId);
      const challenge = await takeChallenge(actor.sessionId);
      if (!challenge) throw conflict('Adding the key took too long. Try again.');
      const added = await verifyNewKey(await rp(), request.body.response, challenge);
      if (!added) {
        throw new AppError(
          400,
          'SECURITY_KEY_INVALID',
          'That security key couldn’t be added. Try again, or try another key.',
        );
      }
      const [existing] = await db
        .select({ id: securityKeys.id })
        .from(securityKeys)
        .where(eq(securityKeys.credentialId, added.credentialId));
      if (existing) throw conflict('That security key is already added.');

      const wasOn = await hasSecondFactor(db, user);
      return db.transaction(async (tx) => {
        const [created] = await tx
          .insert(securityKeys)
          .values({ userId: user.id, name: request.body.name, ...added })
          .returning();
        if (!created) throw new Error('Security key insert returned nothing.');
        await recordAudit(tx, actor, {
          action: 'update',
          entityType: 'user',
          entityId: user.id,
          label: user.fullName,
          changes: {
            securityKey: [null, created.name],
            ...(wasOn ? {} : { twoStepSignIn: [false, true] }),
          },
        });
        return {
          key: {
            id: created.id,
            name: created.name,
            createdAt: created.createdAt.toISOString(),
            lastUsedAt: null,
          },
          recoveryCodes: wasOn ? [] : await replaceRecoveryCodes(tx, user.id),
        };
      });
    },
  );

  app.delete(
    '/mfa/security-keys/:id',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['auth'],
        summary: 'Remove a security key; with no other method, two-step sign-in ends (FR-2.9)',
        params: z.object({ id: z.uuid() }),
        body: mfaPasswordSchema,
        response: { 200: okSchema, 404: errorResponseSchema, ...errors },
      },
    },
    async (request) => {
      const actor = requireActor(request);
      const user = await me(actor.userId);
      await checkPassword(user, request.body.password);
      const securityKey = await ownKey(db, user.id, request.params.id);
      if (!securityKey) throw notFound('Security key not found.');
      const [others] = await db
        .select({ n: count() })
        .from(securityKeys)
        .where(eq(securityKeys.userId, user.id));
      checkNotLast(user, user.totpEnabledAt !== null || (others?.n ?? 0) > 1);
      await db.transaction(async (tx) => {
        await tx.delete(securityKeys).where(eq(securityKeys.id, securityKey.id));
        const off = await removeCodesIfOff(tx, user.id);
        await recordAudit(tx, actor, {
          action: 'update',
          entityType: 'user',
          entityId: user.id,
          label: user.fullName,
          changes: {
            securityKey: [securityKey.name, null],
            ...(off && { twoStepSignIn: [true, false] }),
          },
        });
      });
      return { ok: true as const };
    },
  );
};
