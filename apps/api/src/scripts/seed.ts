// `pnpm db:seed`: development test data (TR-12.4). Safe to run repeatedly: it
// replaces the seeded users and sample race each time. Refuses to run in production.
import { eq, like } from 'drizzle-orm';
import { hashPassword } from '../auth/passwords.ts';
import { loadConfig, loadDotEnv } from '../config.ts';
import { closeDb, createDb } from '../db/client.ts';
import {
  gearCategories,
  gearItems,
  invitations,
  raceRoles,
  races,
  users,
} from '../db/schema/index.ts';
import { SEED_EMAIL_DOMAIN } from '../modules/dev/dev.routes.ts';

/** Every seeded user signs in with this password (development only). */
export const SEED_PASSWORD = 'radio-check-one-two';
const SAMPLE_RACE = 'Ridgeline 100K';
/** Email domain the browser tests use for the people they invite. */
const E2E_EMAIL_DOMAIN = 'e2e.raceorg.test';

loadDotEnv();
const config = loadConfig();
if (config.NODE_ENV === 'production') {
  console.error('Refusing to seed test data in production.');
  process.exit(1);
}

const db = createDb(config.DATABASE_URL);
const email = (name: string) => `${name}@${SEED_EMAIL_DOMAIN}`;

try {
  // Remove seeded users, and accounts and invitations left by the browser tests (E2E_EMAIL_DOMAIN).
  await db.delete(users).where(like(users.email, `%@${SEED_EMAIL_DOMAIN}`));
  await db.delete(users).where(like(users.email, `%@${E2E_EMAIL_DOMAIN}`));
  await db.delete(invitations).where(like(invitations.email, `%@${E2E_EMAIL_DOMAIN}`));
  await db.delete(races).where(eq(races.name, SAMPLE_RACE));

  const [race] = await db
    .insert(races)
    .values({
      name: SAMPLE_RACE,
      startDate: '2027-06-14',
      endDate: '2027-06-14',
      timeZone: 'America/Denver',
      status: 'open',
    })
    .returning();
  if (!race) throw new Error('Sample race was not created.');

  const passwordHash = await hashPassword(SEED_PASSWORD);
  const people = [
    {
      email: email('admin'),
      fullName: 'Avery Admin',
      callsign: 'N0ADM',
      isAdmin: true,
      contactSharing: true,
    },
    {
      email: email('coordinator'),
      fullName: 'Casey Coordinator',
      callsign: 'N1CRD',
      contactSharing: true,
    },
    { email: email('organizer'), fullName: 'Oakley Organizer', kind: 'organizer' as const },
    {
      email: email('operator1'),
      fullName: 'Parker Operator',
      callsign: 'N2OPA',
      contactSharing: true,
    },
    {
      email: email('operator2'),
      fullName: 'Quinn Operator',
      callsign: 'N3OPB',
      contactSharing: false,
    },
    {
      email: email('operator3'),
      fullName: 'Riley Operator',
      callsign: 'N4OPC',
      contactSharing: true,
    },
  ];

  const created = await db
    .insert(users)
    .values(
      people.map((p, i) => ({
        email: p.email,
        passwordHash,
        kind: p.kind ?? ('operator' as const),
        isAdmin: p.isAdmin ?? false,
        fullName: p.fullName,
        callsign: p.callsign ?? null,
        mobilePhone: p.kind === 'organizer' ? null : `(555) 010-01${String(i).padStart(2, '0')}`,
        contactSharing: p.contactSharing ?? false,
      })),
    )
    .returning();

  const byEmail = new Map(created.map((u) => [u.email, u.id]));
  await db.insert(raceRoles).values([
    { userId: byEmail.get(email('coordinator'))!, raceId: race.id, role: 'coordinator' },
    { userId: byEmail.get(email('organizer'))!, raceId: race.id, role: 'organizer' },
  ]);

  // Some gear and sizes, so the operator directory and its filters have data (FR-8.5).
  const categories = await db.select().from(gearCategories);
  const categoryId = (name: string) => {
    const found = categories.find((c) => c.name === name);
    if (!found) throw new Error(`Gear category "${name}" is missing; run pnpm db:migrate.`);
    return found.id;
  };
  const gear = [
    {
      who: 'operator1',
      category: 'VHF/UHF mobile radio',
      description: 'Dual-band mobile, 50 W',
      bandCodes: ['2m', '70cm'],
      modes: ['voice', 'aprs'],
      powerWatts: 50,
    },
    { who: 'operator1', category: 'Battery', description: '100 Ah LiFePO4' },
    {
      who: 'operator2',
      category: 'HF radio',
      description: 'HF transceiver, 100 W',
      bandCodes: ['80m', '40m', '20m', '15m', '10m'],
      modes: ['voice', 'digital'],
      powerWatts: 100,
    },
    { who: 'operator2', category: 'Generator', description: '2 kW inverter generator' },
    {
      who: 'operator3',
      category: 'Handheld radio',
      description: 'Dual-band handheld',
      quantity: 2,
      bandCodes: ['2m', '70cm'],
      modes: ['voice'],
      powerWatts: 5,
    },
    { who: 'coordinator', category: 'Computer', description: 'Laptop with logging software' },
  ];
  await db.insert(gearItems).values(
    gear.map((g) => ({
      userId: byEmail.get(email(g.who))!,
      categoryId: categoryId(g.category),
      description: g.description,
      quantity: g.quantity ?? 1,
      bandCodes: g.bandCodes ?? [],
      modes: g.modes ?? [],
      powerWatts: g.powerWatts ?? null,
    })),
  );
  for (const [who, size] of [
    ['operator1', 'L'],
    ['operator2', 'XL'],
    ['operator3', 'M'],
    ['coordinator', 'M'],
    ['admin', 'L'],
  ]) {
    await db
      .update(users)
      .set({ tshirtSize: size })
      .where(eq(users.id, byEmail.get(email(who!))!));
  }

  console.log(`Seeded ${created.length} test users and the "${SAMPLE_RACE}" sample race.`);
  console.log(`Sign in as any of them with password "${SEED_PASSWORD}":`);
  for (const u of created) console.log(`  ${u.email.padEnd(28)} ${u.fullName}`);
} finally {
  await closeDb(db);
}
