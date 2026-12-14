import { mfaEnableSchema, mfaPasswordSchema, type MfaSetup, type MfaStatus } from '@raceorg/shared';
import { and, count, eq, isNull } from 'drizzle-orm';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { DbOrTx } from '../db/client.ts';
import { mfaRecoveryCodes, users, type User } from '../db/schema/index.ts';
import { recordAudit } from '../lib/audit.ts';
import type { RouteDeps } from '../lib/deps.ts';
import { AppError, conflict, errorResponseSchema } from '../lib/errors.ts';
import { getSettingsCached } from '../modules/settings/settings.repository.ts';
import { requireActor } from './auth.hooks.ts';
import { okSchema } from './auth.schemas.ts';
import {
  hashRecoveryCode,
  newRecoveryCodes,
  newTotpSecret,
  openSecret,
  otpauthUrl,
  qrCodePath,
  sealSecret,
  totpStep,
} from './mfa.ts';
import { verifyPassword } from './passwords.ts';

const statusSchema = z.object({
  enabled: z.boolean(),
  recoveryCodesLeft: z.number(),
  required: z.boolean(),
});
const codesSchema = z.object({ recoveryCodes: z.array(z.string()) });
const errors = { 400: errorResponseSchema, 409: errorResponseSchema };

/** Replaces a user's recovery codes; returns the new ones (shown once). */
async function replaceRecoveryCodes(db: DbOrTx, userId: string): Promise<string[]> {
  const codes = newRecoveryCodes();
  await db.delete(mfaRecoveryCodes).where(eq(mfaRecoveryCodes.userId, userId));
  await db
    .insert(mfaRecoveryCodes)
    .values(codes.map((code) => ({ userId, codeHash: hashRecoveryCode(code) })));
  return codes;
}

/** Ends a user's two-step sign-in: secret, pending secret and recovery codes. */
export async function clearMfa(db: DbOrTx, userId: string): Promise<void> {
  await db
    .update(users)
    .set({ totpSecret: null, totpPendingSecret: null, totpEnabledAt: null, totpLastStep: null })
    .where(eq(users.id, userId));
  await db.delete(mfaRecoveryCodes).where(eq(mfaRecoveryCodes.userId, userId));
}

/** Two-step sign-in for your own account (FR-2.9, TR-5.8). */
export const mfaRoutes: FastifyPluginAsyncZod<RouteDeps> = async (app, { db, config }) => {
  const key = config.MFA_SECRET_KEY;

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
      const { requireAdminMfa } = await getSettingsCached(db);
      return {
        enabled: user.totpEnabledAt !== null,
        recoveryCodesLeft: left?.n ?? 0,
        required: requireAdminMfa && user.isAdmin,
      };
    },
  );

  app.post(
    '/mfa/setup',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['auth'],
        summary: 'Start setting up an authenticator app: a new secret and QR code (FR-2.9)',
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
      if (user.totpEnabledAt) throw conflict('Two-step sign-in is already on.');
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
        summary: 'Turn on two-step sign-in with a code from the new app (FR-2.9)',
        body: mfaEnableSchema,
        response: { 200: codesSchema, ...errors },
      },
    },
    async (request) => {
      const actor = requireActor(request);
      const user = await me(actor.userId);
      if (user.totpEnabledAt) throw conflict('Two-step sign-in is already on.');
      if (!user.totpPendingSecret) throw conflict('Start the setup again.');
      const step = totpStep(openSecret(user.totpPendingSecret, key), request.body.code);
      if (step === null) {
        const message = 'That code isn’t right. Check the time on your phone and try again.';
        throw new AppError(400, 'INVALID_MFA_CODE', message, { code: message });
      }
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
        const codes = await replaceRecoveryCodes(tx, user.id);
        await recordAudit(tx, actor, {
          action: 'update',
          entityType: 'user',
          entityId: user.id,
          label: user.fullName,
          changes: { twoStepSignIn: [false, true] },
        });
        return codes;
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
        summary: 'Turn off two-step sign-in (FR-2.9)',
        body: mfaPasswordSchema,
        response: { 200: okSchema, ...errors },
      },
    },
    async (request) => {
      const actor = requireActor(request);
      const user = await me(actor.userId);
      await checkPassword(user, request.body.password);
      const { requireAdminMfa } = await getSettingsCached(db);
      if (requireAdminMfa && user.isAdmin) {
        throw conflict('Administrators must use two-step sign-in in this organization.');
      }
      await db.transaction(async (tx) => {
        await clearMfa(tx, user.id);
        await recordAudit(tx, actor, {
          action: 'update',
          entityType: 'user',
          entityId: user.id,
          label: user.fullName,
          changes: { twoStepSignIn: [true, false] },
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
      if (!user.totpEnabledAt) throw conflict('Two-step sign-in is off.');
      return { recoveryCodes: await replaceRecoveryCodes(db, user.id) };
    },
  );
};
