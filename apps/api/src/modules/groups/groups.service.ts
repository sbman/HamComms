import type { GroupDetail, GroupMemberView, GroupSummary } from '@hamcomms/shared';
import { and, count, eq, inArray, isNull, ne, or, sql, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import { can, type Actor } from '../../auth/permissions.ts';
import type { Database, DbOrTx } from '../../db/client.ts';
import {
  clubApplications,
  groupMembers,
  groups,
  users,
  type Event,
  type Group,
} from '../../db/schema/index.ts';
import { groupEventOpenEmail } from '../../email/templates/group-emails.ts';
import type { RouteDeps } from '../../lib/deps.ts';
import { AppError, notFound } from '../../lib/errors.ts';

export const groupSummarySchema = z.object({
  id: z.string(),
  name: z.string(),
  verifiedClub: z.boolean(),
  kind: z.enum(['team', 'club']),
  description: z.string(),
  countryCode: z.string().nullable(),
  regionName: z.string().nullable(),
  county: z.string().nullable(),
  joinPolicy: z.enum(['open', 'approval', 'invite']),
  memberCount: z.number(),
  hasLogo: z.boolean(),
  suspended: z.boolean(),
  myMembership: z
    .object({
      role: z.enum(['member', 'manager']),
      status: z.enum(['active', 'pending', 'invited']),
      notifyEvents: z.boolean(),
    })
    .nullable(),
});

export const groupDetailSchema = groupSummarySchema.extend({
  website: z.string().nullable(),
  contactEmail: z.string().nullable(),
  clubCallsign: z.string().nullable(),
  suspensionReason: z.string().nullable(),
  pendingApplication: z
    .object({ id: z.string(), kind: z.enum(['new', 'change']), createdAt: z.string() })
    .nullable(),
  permissions: z.object({ manage: z.boolean(), administer: z.boolean(), viewMembers: z.boolean() }),
});

export const groupMemberSchema = z.object({
  id: z.string(),
  fullName: z.string(),
  callsign: z.string().nullable(),
  role: z.enum(['member', 'manager']),
  status: z.enum(['active', 'pending', 'invited']),
  email: z.string().optional(),
  mobilePhone: z.string().nullable().optional(),
});

/**
 * A group the actor may see (FR-17.8): suspended groups only to their
 * managers and Administrators (FR-17.13); invite-only groups only to their
 * members, the people invited to them, and Administrators (FR-17.5). 404
 * otherwise.
 */
export async function loadGroup(db: DbOrTx, actor: Actor, id: string): Promise<Group> {
  const [group] = await db.select().from(groups).where(eq(groups.id, id));
  if (!group) throw notFound('Group not found.');
  const supervisor = can.superviseGroups(actor) || can.manageGroup(actor, group.id);
  if (group.suspendedAt && !supervisor) throw notFound('Group not found.');
  if (group.joinPolicy === 'invite' && !supervisor) {
    const [mine] = await db
      .select({ status: groupMembers.status })
      .from(groupMembers)
      .where(and(eq(groupMembers.groupId, group.id), eq(groupMembers.userId, actor.userId)));
    if (!mine || mine.status === 'pending') throw notFound('Group not found.');
  }
  return group;
}

/**
 * FR-17.5, FR-17.8: the groups in the directory for this viewer: invite-only
 * groups only if they belong to it or were invited, suspended groups only if
 * they manage it; everything for Administrators.
 */
export function directoryWhere(actor: Actor): SQL | undefined {
  if (can.superviseGroups(actor)) return undefined;
  const managed = [...(actor.managedGroupIds ?? [])];
  const inGroup = sql`exists (select 1 from ${groupMembers} where ${groupMembers.groupId} = ${groups.id} and ${groupMembers.userId} = ${actor.userId} and ${groupMembers.status} in ('active', 'invited'))`;
  return or(
    and(isNull(groups.suspendedAt), or(ne(groups.joinPolicy, 'invite'), inGroup)),
    managed.length ? inArray(groups.id, managed) : undefined,
  );
}

/** A group the actor manages, or that an Administrator supervises. */
export async function loadManagedGroup(db: DbOrTx, actor: Actor, id: string): Promise<Group> {
  const group = await loadGroup(db, actor, id);
  if (!can.manageGroup(actor, group.id) && !can.superviseGroups(actor))
    throw new AppError(403, 'FORBIDDEN', 'Only the group’s Group Managers can do that.');
  return group;
}

async function memberCounts(db: DbOrTx, ids: string[]) {
  if (ids.length === 0) return new Map<string, number>();
  const rows = await db
    .select({ groupId: groupMembers.groupId, n: count() })
    .from(groupMembers)
    .where(and(inArray(groupMembers.groupId, ids), eq(groupMembers.status, 'active')))
    .groupBy(groupMembers.groupId);
  return new Map(rows.map((r) => [r.groupId, r.n]));
}

async function myMemberships(db: DbOrTx, actor: Actor, ids: string[]) {
  if (ids.length === 0) return new Map<string, GroupSummary['myMembership']>();
  const rows = await db
    .select()
    .from(groupMembers)
    .where(and(eq(groupMembers.userId, actor.userId), inArray(groupMembers.groupId, ids)));
  return new Map(
    rows.map((m) => [m.groupId, { role: m.role, status: m.status, notifyEvents: m.notifyEvents }]),
  );
}

/** Groups as list entries, with member counts and the viewer's membership. */
export async function toSummaries(
  db: DbOrTx,
  actor: Actor,
  rows: Group[],
): Promise<GroupSummary[]> {
  const ids = rows.map((g) => g.id);
  const counts = await memberCounts(db, ids);
  const mine = await myMemberships(db, actor, ids);
  return rows.map((g) => ({
    id: g.id,
    name: g.name,
    verifiedClub: g.kind === 'club',
    kind: g.kind,
    description: g.description,
    countryCode: g.countryCode,
    regionName: g.regionName,
    county: g.county,
    joinPolicy: g.joinPolicy,
    memberCount: counts.get(g.id) ?? 0,
    hasLogo: g.logoKey !== null,
    suspended: g.suspendedAt !== null,
    myMembership: mine.get(g.id) ?? null,
  }));
}

/** Everything on a group's page (FR-17.8). */
export async function groupDetail(db: DbOrTx, actor: Actor, group: Group): Promise<GroupDetail> {
  const [summary] = await toSummaries(db, actor, [group]);
  const manage = can.manageGroup(actor, group.id);
  const administer = can.superviseGroups(actor);
  const [pending] =
    manage || administer
      ? await db
          .select({
            id: clubApplications.id,
            kind: clubApplications.kind,
            createdAt: clubApplications.createdAt,
          })
          .from(clubApplications)
          .where(
            and(eq(clubApplications.groupId, group.id), eq(clubApplications.status, 'pending')),
          )
      : [];
  return {
    ...summary!,
    website: group.website,
    contactEmail: group.contactEmail,
    clubCallsign: group.clubCallsign,
    suspensionReason: manage || administer ? group.suspensionReason : null,
    pendingApplication: pending
      ? { id: pending.id, kind: pending.kind, createdAt: pending.createdAt.toISOString() }
      : null,
    permissions: {
      manage: manage || administer,
      administer,
      viewMembers: can.viewGroupMembers(actor, group.id) || manage,
    },
  };
}

/**
 * The group's members (FR-17.9): names and callsigns for members; contact
 * details for those who share them with their groups (FR-7.8 b), or for
 * everyone to Administrators. Managers also see pending and invited people.
 */
export async function groupMembersFor(
  db: DbOrTx,
  actor: Actor,
  group: Group,
): Promise<GroupMemberView[]> {
  const manage = can.manageGroup(actor, group.id) || can.superviseGroups(actor);
  const rows = await db
    .select({ member: groupMembers, user: users })
    .from(groupMembers)
    .innerJoin(users, eq(users.id, groupMembers.userId))
    .where(
      and(
        eq(groupMembers.groupId, group.id),
        isNull(users.archivedAt),
        manage ? undefined : eq(groupMembers.status, 'active'),
      ),
    )
    .orderBy(sql`${groupMembers.role} = 'manager' DESC`, users.fullName);
  return rows.map(({ member, user }) => {
    const view: GroupMemberView = {
      id: user.id,
      fullName: user.fullName,
      callsign: user.callsign,
      role: member.role,
      status: member.status,
    };
    const access = can.seeContact(actor, {
      id: user.id,
      contactSharing: user.contactSharing,
      groupContactSharing: user.groupContactSharing,
      groupIds: member.status === 'active' ? [group.id] : [],
      workingEventIds: [],
      assignedEventIds: [],
      managedEventIds: [],
    });
    if (access !== 'none' && member.status === 'active') {
      view.email = user.email;
      view.mobilePhone = user.mobilePhone;
    }
    return view;
  });
}

/** FR-17.4: how many active Group Managers a group has, other than `except`. */
export async function otherManagers(db: DbOrTx, groupId: string, except: string) {
  const [row] = await db
    .select({ n: count() })
    .from(groupMembers)
    .where(
      and(
        eq(groupMembers.groupId, groupId),
        eq(groupMembers.role, 'manager'),
        eq(groupMembers.status, 'active'),
        ne(groupMembers.userId, except),
      ),
    );
  return row?.n ?? 0;
}

/**
 * FR-17.20: club names and callsigns are unique among clubs, and no team may
 * use a verified club's. `exceptGroupId` is the group being named.
 */
export async function checkClubIdentity(
  db: DbOrTx,
  { name, callsign }: { name: string; callsign?: string | null },
  exceptGroupId: string | null,
) {
  const clash = await db
    .select({ id: groups.id, name: groups.name, clubCallsign: groups.clubCallsign })
    .from(groups)
    .where(
      and(
        eq(groups.kind, 'club'),
        exceptGroupId ? ne(groups.id, exceptGroupId) : undefined,
        or(
          sql`lower(${groups.name}) = lower(${name})`,
          callsign ? eq(groups.clubCallsign, callsign) : undefined,
        ),
      ),
    );
  if (clash.length === 0) return;
  const byName = clash.some((c) => c.name.toLowerCase() === name.toLowerCase());
  const message = byName
    ? 'A verified club already has that name.'
    : 'A verified club already has that callsign.';
  throw new AppError(
    409,
    'CLUB_NAME_TAKEN',
    message,
    byName ? { name: message, clubName: message } : { clubCallsign: message },
  );
}

/**
 * FR-17.14: tell members who asked that their group's event is open for
 * requests: the owning group's members if the event is Public, or the
 * members of the group it is limited to.
 */
export async function notifyGroupsOfOpening(
  deps: Pick<RouteDeps, 'db' | 'config' | 'sendEmail'>,
  event: Pick<
    Event,
    'id' | 'name' | 'visibility' | 'ownerGroupId' | 'visibleGroupId' | 'suspendedAt'
  >,
) {
  if (event.suspendedAt) return;
  const groupId =
    event.visibility === 'group'
      ? event.visibleGroupId
      : event.visibility === 'public'
        ? event.ownerGroupId
        : null;
  if (!groupId) return;
  const { db, config, sendEmail } = deps;
  const [group] = await db.select().from(groups).where(eq(groups.id, groupId));
  if (!group || group.suspendedAt) return;
  const recipients = await db
    .select({ email: users.email })
    .from(groupMembers)
    .innerJoin(users, eq(users.id, groupMembers.userId))
    .where(
      and(
        eq(groupMembers.groupId, groupId),
        eq(groupMembers.status, 'active'),
        eq(groupMembers.notifyEvents, true),
        isNull(users.deactivatedAt),
        isNull(users.archivedAt),
      ),
    );
  const url = new URL(`/events/${event.id}`, config.APP_URL).toString();
  for (const { email } of recipients)
    await sendEmail({
      to: email,
      ...groupEventOpenEmail({ groupName: group.name, eventName: event.name, url }),
    });
}

/** Administrators' email addresses, for club applications (FR-17.21). */
export async function administratorEmails(db: Database): Promise<string[]> {
  const rows = await db
    .select({ email: users.email })
    .from(users)
    .where(and(eq(users.isAdmin, true), isNull(users.deactivatedAt), isNull(users.archivedAt)));
  return rows.map((r) => r.email);
}
