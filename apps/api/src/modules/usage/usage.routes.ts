import { USAGE_FIGURES } from '@hamcomms/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { RouteDeps } from '../../lib/deps.ts';
import { measureUsage, type UsageDeps } from './usage.service.ts';

const figureSchema = z.object({
  key: z.enum(USAGE_FIGURES),
  label: z.string(),
  unit: z.enum(['bytes', 'count']),
  used: z.number(),
  limit: z.number().nullable(),
  percent: z.number().nullable(),
  warning: z.boolean(),
  note: z.string().optional(),
});

const reportSchema = z.object({
  measuredAt: z.string(),
  warnPercent: z.number(),
  figures: z.array(figureSchema),
  counts: z.object({ members: z.number(), events: z.number(), groups: z.number() }),
  r2: z.object({ configured: z.boolean(), available: z.boolean(), note: z.string().optional() }),
});

/** FR-16.5–FR-16.7: how much of the hosting plans HamComms uses (Administrators). */
export const usageRoutes: FastifyPluginAsyncZod<
  RouteDeps & { usage: Omit<UsageDeps, 'db'> }
> = async (app, { db, usage }) => {
  app.get(
    '/admin/usage',
    {
      config: { access: 'admin' },
      schema: {
        tags: ['usage'],
        summary: 'Usage of the hosting plans against their limits (FR-16.5–FR-16.7)',
        response: { 200: reportSchema },
      },
    },
    async () => measureUsage({ db, ...usage }),
  );
};
