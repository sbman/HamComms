import { IMPORT_MAX_ROWS, importRowSchema, type ImportResultRow } from '@hamcomms/shared';
import { eq, inArray } from 'drizzle-orm';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { requireActor } from '../../auth/auth.hooks.ts';
import { groups, users } from '../../db/schema/index.ts';
import { recordAudit } from '../../lib/audit.ts';
import type { RouteDeps } from '../../lib/deps.ts';
import { errorResponseSchema, notFound } from '../../lib/errors.ts';
import { conflictingEmails, createInvitation, sendInvitationEmail } from './invitations.service.ts';

const resultRow = z.object({
  line: z.number(),
  email: z.string(),
  fullName: z.string(),
  outcome: z.enum(['invite', 'member', 'invited', 'duplicate', 'invalid']),
  message: z.string().nullable(),
});

/**
 * FR-16.2: Administrators import people from a CSV file (read in the browser)
 * and invite them as Operators, optionally to join a group when they accept.
 * With `send: false` it only says what would happen.
 */
export const importRoutes: FastifyPluginAsyncZod<RouteDeps> = async (app, deps) => {
  const { db } = deps;
  app.post(
    '/import',
    {
      config: { access: 'admin' },
      schema: {
        tags: ['invitations'],
        summary: 'Preview or send invitations for people imported from a CSV file (FR-16.2)',
        body: z.object({
          rows: z
            .array(
              z.object({
                fullName: z.string().max(200),
                email: z.string().max(320),
                callsign: z.string().max(40).optional(),
              }),
            )
            .min(1)
            .max(IMPORT_MAX_ROWS),
          groupId: z.uuid().nullable().default(null),
          send: z.boolean(),
        }),
        response: {
          200: z.object({ rows: z.array(resultRow), sent: z.number() }),
          400: errorResponseSchema,
          404: errorResponseSchema,
        },
      },
    },
    async (request) => {
      const actor = requireActor(request);
      const { groupId, send } = request.body;
      let groupName: string | null = null;
      if (groupId) {
        const [group] = await db
          .select({ name: groups.name })
          .from(groups)
          .where(eq(groups.id, groupId));
        if (!group) throw notFound('Group not found.');
        groupName = group.name;
      }

      // Check each row on its own, so one bad row doesn't stop the rest.
      const parsed = request.body.rows.map((raw, i) => ({
        line: i + 2, // the header is line 1
        raw,
        result: importRowSchema.safeParse(raw),
      }));
      const valid = parsed.flatMap((p) => (p.result.success ? [p.result.data.email] : []));
      const { withAccount, alreadyInvited } = await conflictingEmails(db, valid);
      const callsigns = parsed.flatMap((p) =>
        p.result.success && p.result.data.callsign ? [p.result.data.callsign] : [],
      );
      const takenCallsigns = new Set(
        callsigns.length
          ? (
              await db
                .select({ callsign: users.callsign })
                .from(users)
                .where(inArray(users.callsign, callsigns))
            ).map((u) => u.callsign)
          : [],
      );
      const seen = new Set<string>();
      const rows: ImportResultRow[] = parsed.map(({ line, raw, result }) => {
        const base = { line, email: raw.email, fullName: raw.fullName };
        if (!result.success)
          return {
            ...base,
            outcome: 'invalid',
            message: result.error.issues[0]?.message ?? 'This row isn’t valid.',
          };
        const email = result.data.email.toLowerCase();
        if (seen.has(email))
          return { ...base, outcome: 'duplicate', message: 'Listed earlier in the file.' };
        seen.add(email);
        if (withAccount.has(email))
          return { ...base, outcome: 'member', message: 'Already has an account.' };
        if (alreadyInvited.has(email))
          return { ...base, outcome: 'invited', message: 'Already has an open invitation.' };
        if (result.data.callsign && takenCallsigns.has(result.data.callsign))
          return {
            ...base,
            outcome: 'invite',
            message: 'A member already has this callsign, so it isn’t offered with the invitation.',
          };
        return { ...base, outcome: 'invite', message: null };
      });
      if (!send) return { rows, sent: 0 };

      let sent = 0;
      for (const [i, row] of rows.entries()) {
        const data = parsed[i]!.result.data;
        if (row.outcome !== 'invite' || !data) continue;
        const callsign = data.callsign && !takenCallsigns.has(data.callsign) ? data.callsign : null;
        const { invitation, token } = await createInvitation(db, {
          email: data.email,
          role: 'operator',
          eventIds: [],
          invitedBy: actor.userId,
          approvalMethod: 'admin',
          approvedBy: actor.userId,
          groupId,
          fullName: data.fullName,
          callsign,
        });
        await sendInvitationEmail(deps, invitation, token);
        await recordAudit(db, actor, {
          action: 'create',
          entityType: 'invitation',
          entityId: invitation.id,
          label: data.email,
          changes: { role: 'operator', imported: true, ...(groupName && { group: groupName }) },
        });
        sent++;
      }
      return { rows, sent };
    },
  );
};
