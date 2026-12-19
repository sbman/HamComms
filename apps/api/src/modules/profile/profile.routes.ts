import { profileUpdateSchema } from '@hamcomms/shared';
import { eq } from 'drizzle-orm';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { requireActor } from '../../auth/auth.hooks.ts';
import { users } from '../../db/schema/index.ts';
import type { RouteDeps } from '../../lib/deps.ts';
import { errorResponseSchema, notFound } from '../../lib/errors.ts';
import { getSettings } from '../settings/settings.repository.ts';
import { previousCallsigns, recordCallsignChange } from './callsign-changes.ts';
import { profileSchema, toProfile, updateProfile } from './profile.service.ts';

/** Your own profile (FR-7.5, FR-7.9) and the settings the profile form needs. */
export const profileRoutes: FastifyPluginAsyncZod<RouteDeps> = async (app, deps) => {
  const { db } = deps;
  app.get(
    '/profile',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['profile'],
        summary: 'Your profile',
        response: { 200: z.object({ profile: profileSchema }) },
      },
    },
    async (request) => {
      const [user] = await db
        .select()
        .from(users)
        .where(eq(users.id, requireActor(request).userId));
      if (!user) throw notFound('Profile not found.');
      return { profile: toProfile(user, await previousCallsigns(db, user)) };
    },
  );

  app.patch(
    '/profile',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['profile'],
        summary:
          'Update your profile (the sign-in email is changed with a confirmation link, FR-7.5)',
        body: profileUpdateSchema,
        response: {
          200: z.object({ profile: profileSchema }),
          400: errorResponseSchema,
          409: errorResponseSchema,
        },
      },
    },
    async (request) => {
      const [user] = await db
        .select()
        .from(users)
        .where(eq(users.id, requireActor(request).userId));
      if (!user) throw notFound('Profile not found.');
      const updated = await updateProfile(db, user, request.body);
      // FR-7.14: a new callsign is recorded, the member emailed and the licence checked.
      await recordCallsignChange(deps, user, updated, requireActor(request));
      return { profile: toProfile(updated, await previousCallsigns(db, updated)) };
    },
  );

  app.get(
    '/settings',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['profile'],
        summary: 'Organization settings everyone signed in may read (NFR-3.5)',
        response: {
          200: z.object({
            organizationName: z.string(),
            tshirtSizes: z.array(z.string()),
            defaultTimeZone: z.string(),
          }),
        },
      },
    },
    async () => {
      const { organizationName, tshirtSizes, defaultTimeZone } = await getSettings(db);
      return { organizationName, tshirtSizes, defaultTimeZone };
    },
  );
};
