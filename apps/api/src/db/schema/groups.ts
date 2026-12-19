import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  pgTable,
  primaryKey,
  text,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { id, timestamps, timestamptz } from '../columns.ts';
import { users } from './auth.ts';

export const GROUP_KINDS = ['team', 'club'] as const;
export const GROUP_JOIN_POLICIES = ['open', 'approval', 'invite'] as const;
export const GROUP_ROLES = ['member', 'manager'] as const;
export const GROUP_MEMBER_STATUSES = ['active', 'pending', 'invited'] as const;

/**
 * Groups (FR-17): teams that anyone can start (an Event Administrator), and
 * clubs, which an Administrator has verified with the club's representative
 * (FR-17.15–FR-17.21). A group can own events (FR-17.10) and limit who sees
 * an event (FR-4.19).
 */
export const groups = pgTable(
  'groups',
  {
    id: id(),
    name: text().notNull(),
    kind: text({ enum: GROUP_KINDS }).notNull().default('team'),
    description: text().notNull().default(''),
    /** The group's region (FR-17.1), like an event's (FR-4.14). */
    countryCode: text(),
    regionName: text(),
    county: text(),
    website: text(),
    contactEmail: text(),
    /** The club's callsign (FR-17.16), upper case; clubs only. */
    clubCallsign: text(),
    joinPolicy: text({ enum: GROUP_JOIN_POLICIES }).notNull().default('approval'),
    /** The group's logo in file storage (FR-17.1), or null. */
    logoKey: text(),
    logoContentType: text(),
    /** FR-17.17: when a club was verified, and by whom. */
    verifiedAt: timestamptz(),
    verifiedBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    /** FR-17.13: hidden from the directory while set. */
    suspendedAt: timestamptz(),
    suspensionReason: text(),
    ...timestamps,
  },
  (t) => [
    // FR-17.20: club names and callsigns are unique among clubs.
    uniqueIndex('groups_club_name_unique')
      .on(sql`lower(${t.name})`)
      .where(sql`${t.kind} = 'club'`),
    uniqueIndex('groups_club_callsign_unique')
      .on(t.clubCallsign)
      .where(sql`${t.kind} = 'club' AND ${t.clubCallsign} IS NOT NULL`),
    check('groups_kind', sql`${t.kind} IN ('team', 'club')`),
    check('groups_join_policy', sql`${t.joinPolicy} IN ('open', 'approval', 'invite')`),
    check('groups_club_verified', sql`(${t.kind} = 'club') = (${t.verifiedAt} IS NOT NULL)`),
    check('groups_callsign_upper', sql`${t.clubCallsign} = upper(${t.clubCallsign})`),
    check('groups_suspension', sql`(${t.suspendedAt} IS NULL) = (${t.suspensionReason} IS NULL)`),
  ],
);

/**
 * Who belongs to a group (FR-17.5–FR-17.7): active members and managers,
 * people waiting for a manager's approval, and people a manager invited.
 */
export const groupMembers = pgTable(
  'group_members',
  {
    groupId: uuid()
      .notNull()
      .references(() => groups.id, { onDelete: 'cascade' }),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    role: text({ enum: GROUP_ROLES }).notNull().default('member'),
    status: text({ enum: GROUP_MEMBER_STATUSES }).notNull().default('active'),
    /** FR-17.14: email me when this group opens an event for requests. */
    notifyEvents: boolean().notNull().default(false),
    /** FR-22.6: who sent an invitation (status `invited`), for their Home page. */
    invitedBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    ...timestamps,
  },
  (t) => [
    primaryKey({ columns: [t.groupId, t.userId] }),
    index('group_members_user_id').on(t.userId),
    check('group_members_role', sql`${t.role} IN ('member', 'manager')`),
    check('group_members_status', sql`${t.status} IN ('active', 'pending', 'invited')`),
    // A manager is always an active member.
    check('group_members_manager_active', sql`${t.role} = 'member' OR ${t.status} = 'active'`),
  ],
);

export const CLUB_APPLICATION_KINDS = ['new', 'change'] as const;
export const CLUB_APPLICATION_STATUSES = ['pending', 'approved', 'declined', 'withdrawn'] as const;

/**
 * Applications to make a group a verified club, or to change a club's name or
 * callsign (FR-17.16–FR-17.21). The Administrator records how they verified
 * it with the club's representative.
 */
export const clubApplications = pgTable(
  'club_applications',
  {
    id: id(),
    groupId: uuid()
      .notNull()
      .references(() => groups.id, { onDelete: 'cascade' }),
    kind: text({ enum: CLUB_APPLICATION_KINDS }).notNull().default('new'),
    applicantId: uuid().references(() => users.id, { onDelete: 'set null' }),
    clubName: text().notNull(),
    clubCallsign: text(),
    website: text(),
    countryCode: text(),
    regionName: text(),
    county: text(),
    representativeName: text().notNull(),
    representativeRole: text().notNull(),
    representativeEmail: text(),
    representativePhone: text(),
    note: text(),
    status: text({ enum: CLUB_APPLICATION_STATUSES }).notNull().default('pending'),
    /** FR-17.17: how the Administrator confirmed it, and where the contact came from. */
    verificationMethod: text(),
    verificationNotes: text(),
    /** FR-17.18: a confirmation request emailed to the representative. */
    confirmationEmail: text(),
    confirmationTokenHash: text().unique(),
    confirmationSentAt: timestamptz(),
    confirmationAnswer: text({ enum: ['confirmed', 'denied'] }),
    confirmationAnsweredAt: timestamptz(),
    decidedBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    decidedAt: timestamptz(),
    declineReason: text(),
    ...timestamps,
  },
  (t) => [
    index('club_applications_group_id').on(t.groupId),
    uniqueIndex('club_applications_one_pending')
      .on(t.groupId)
      .where(sql`${t.status} = 'pending'`),
    check('club_applications_kind', sql`${t.kind} IN ('new', 'change')`),
    check(
      'club_applications_status',
      sql`${t.status} IN ('pending', 'approved', 'declined', 'withdrawn')`,
    ),
  ],
);

export type Group = typeof groups.$inferSelect;
export type GroupMember = typeof groupMembers.$inferSelect;
export type ClubApplication = typeof clubApplications.$inferSelect;
