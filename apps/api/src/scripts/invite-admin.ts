// `pnpm admin:invite <email>`: create an Administrator invitation and print its
// link (NFR-3.6). This is how the first Administrator is created on a new
// installation, since there is no open registration.
import { and, eq, isNull, sql } from 'drizzle-orm';
import { emailSchema } from '@hamcomms/shared';
import { loadConfig, loadDotEnv } from '../config.ts';
import { closeDb, createDb } from '../db/client.ts';
import { invitations, users } from '../db/schema/index.ts';
import {
  acceptUrl,
  createInvitation,
  refreshInvitationToken,
} from '../modules/invitations/invitations.service.ts';

loadDotEnv();
const config = loadConfig();
const parsed = emailSchema.safeParse(process.argv[2] ?? '');
if (!parsed.success) {
  console.error('Usage: pnpm admin:invite <email>');
  process.exit(1);
}
const email = parsed.data;
const db = createDb(config.DATABASE_URL);

try {
  const [existing] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(sql`lower(${users.email})`, email));
  if (existing) {
    console.error(`${email} already has an account.`);
    process.exit(1);
  }

  const [open] = await db
    .select()
    .from(invitations)
    .where(
      and(
        eq(sql`lower(${invitations.email})`, email),
        isNull(invitations.acceptedAt),
        isNull(invitations.revokedAt),
      ),
    );

  const { invitation, token } = open
    ? await refreshInvitationToken(db, open.id)
    : await createInvitation(db, { email, role: 'administrator', eventIds: [], invitedBy: null });

  if (invitation.role !== 'administrator') {
    console.error(`${email} already has an open ${invitation.role} invitation; revoke it first.`);
    process.exit(1);
  }

  console.log(`Administrator invitation for ${email}.`);
  console.log(
    `Open this link to set a password and finish the profile (expires ${invitation.expiresAt.toISOString()}):`,
  );
  console.log(`\n  ${acceptUrl(config, token)}\n`);
} finally {
  await closeDb(db);
}
