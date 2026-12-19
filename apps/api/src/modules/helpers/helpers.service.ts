import type { HelperGearView, HelperView } from '@hamcomms/shared';
import { and, asc, eq, gte, inArray, isNull, sql } from 'drizzle-orm';
import { can, type Actor } from '../../auth/permissions.ts';
import type { DbOrTx } from '../../db/client.ts';
import {
  assignments,
  events,
  gearCategories,
  groupMembers,
  groups,
  helperGear,
  helperMatches,
  helpers,
  users,
  type Helper,
} from '../../db/schema/index.ts';
import { helperMatchEmail } from '../../email/templates/group-emails.ts';
import type { RouteDeps } from '../../lib/deps.ts';
import { AppError, notFound } from '../../lib/errors.ts';

/** A helper of a group, not removed; for its Group Managers and Administrators (FR-11.8). */
export async function loadManagedHelper(db: DbOrTx, actor: Actor, groupId: string, id: string) {
  const [helper] = await db
    .select()
    .from(helpers)
    .where(and(eq(helpers.id, id), eq(helpers.groupId, groupId), isNull(helpers.removedAt)));
  if (!helper) throw notFound('Helper not found.');
  if (!can.manageHelpers(actor, groupId))
    throw new AppError(403, 'FORBIDDEN', 'Only the group’s Group Managers can do that.');
  return helper;
}

/** Each helper's gear, by helper. */
export async function gearOf(db: DbOrTx, helperIds: string[]) {
  const result = new Map<string, HelperGearView[]>();
  if (helperIds.length === 0) return result;
  const rows = await db
    .select({
      helperId: helperGear.helperId,
      categoryId: helperGear.categoryId,
      categoryName: gearCategories.name,
      description: helperGear.description,
      quantity: helperGear.quantity,
    })
    .from(helperGear)
    .innerJoin(gearCategories, eq(gearCategories.id, helperGear.categoryId))
    .where(inArray(helperGear.helperId, helperIds))
    .orderBy(asc(gearCategories.name));
  for (const { helperId, ...g } of rows) result.set(helperId, [...(result.get(helperId) ?? []), g]);
  return result;
}

export function helperView(helper: Helper, gear: HelperGearView[]): HelperView {
  return {
    id: helper.id,
    fullName: helper.fullName,
    callsign: helper.callsign,
    mobilePhone: helper.mobilePhone,
    notes: helper.notes,
    gear,
  };
}

/** FR-11.8: a helper's callsign is free among helpers and never a member's. */
export async function checkHelperCallsign(db: DbOrTx, callsign: string | null, exceptId?: string) {
  if (!callsign) return;
  const [member] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.callsign, callsign));
  const fields = { callsign: '' };
  if (member) {
    fields.callsign =
      'A member has this callsign. Assign them as a member instead, or check the callsign.';
    throw new AppError(409, 'CALLSIGN_TAKEN', fields.callsign, fields);
  }
  const [other] = await db
    .select({ id: helpers.id })
    .from(helpers)
    .where(and(eq(helpers.callsign, callsign), isNull(helpers.removedAt)));
  if (other && other.id !== exceptId) {
    fields.callsign = 'Another group already lists a helper with this callsign.';
    throw new AppError(409, 'CALLSIGN_TAKEN', fields.callsign, fields);
  }
}

/**
 * FR-11.10: helpers this manager may assign: those of the groups the manager
 * manages or belongs to, not removed.
 */
export function assignableHelpersWhere(actor: Actor) {
  const groupIds = [...new Set([...(actor.groupIds ?? []), ...(actor.managedGroupIds ?? [])])];
  if (groupIds.length === 0) return sql`false`;
  return and(isNull(helpers.removedAt), inArray(helpers.groupId, groupIds))!;
}

/**
 * FR-11.11: whether the viewer sees a helper's phone, notes and gear: the
 * event's managers, the helper's group's members, and Administrators.
 */
export function seesHelperDetails(viewer: Actor, eventId: string, groupId: string | null) {
  return (
    viewer.isAdmin ||
    viewer.ownedEventIds.has(eventId) ||
    viewer.coordinatorEventIds.has(eventId) ||
    (!!groupId && (viewer.groupIds ?? []).includes(groupId))
  );
}

/**
 * FR-14.7: when an account has a callsign a helper has, asks the helper's
 * Group Managers to confirm it is the same person. The member isn't told.
 */
export async function noteHelperMatch(
  deps: Pick<RouteDeps, 'db' | 'config' | 'sendEmail'>,
  user: { id: string; callsign: string | null },
) {
  if (!user.callsign) return;
  const { db, config, sendEmail } = deps;
  const [helper] = await db
    .select({ id: helpers.id, fullName: helpers.fullName, groupId: helpers.groupId })
    .from(helpers)
    .where(and(eq(helpers.callsign, user.callsign), isNull(helpers.removedAt)));
  if (!helper?.groupId) return;
  const inserted = await db
    .insert(helperMatches)
    .values({ helperId: helper.id, userId: user.id })
    .onConflictDoNothing()
    .returning({ id: helperMatches.id });
  if (inserted.length === 0) return;
  const [group] = await db
    .select({ name: groups.name })
    .from(groups)
    .where(eq(groups.id, helper.groupId));
  const managers = await db
    .select({ email: users.email })
    .from(groupMembers)
    .innerJoin(users, eq(users.id, groupMembers.userId))
    .where(
      and(
        eq(groupMembers.groupId, helper.groupId),
        eq(groupMembers.role, 'manager'),
        eq(groupMembers.status, 'active'),
        isNull(users.deactivatedAt),
      ),
    );
  for (const m of managers)
    await sendEmail({
      to: m.email,
      ...helperMatchEmail({
        groupName: group?.name ?? 'your group',
        helper: helper.fullName,
        url: new URL(`/groups/${helper.groupId}`, config.APP_URL).toString(),
      }),
    });
}

const HISTORY_DAYS = 60;

/**
 * FR-14.7: a confirmed match: the helper's assignments in events from the last
 * 60 days, and all later ones, become the member's; the helper is removed.
 * Assignments that would clash with the member's own at the same station stay
 * with the helper.
 */
export async function mergeHelper(tx: DbOrTx, helper: Helper, userId: string) {
  const since = new Date(Date.now() - HISTORY_DAYS * 86_400_000).toISOString().slice(0, 10);
  const movable = await tx
    .select({ id: assignments.id, stationId: assignments.stationId })
    .from(assignments)
    .innerJoin(events, eq(events.id, assignments.eventId))
    .where(and(eq(assignments.helperId, helper.id), gte(events.endDate, since)));
  const taken = new Set(
    (
      await tx
        .select({ stationId: assignments.stationId })
        .from(assignments)
        .where(eq(assignments.userId, userId))
    ).map((a) => a.stationId),
  );
  const ids = movable.filter((a) => !taken.has(a.stationId)).map((a) => a.id);
  if (ids.length > 0)
    await tx
      .update(assignments)
      .set({ userId, helperId: null })
      .where(inArray(assignments.id, ids));
  await removeHelper(tx, helper.id, userId);
  return ids.length;
}

/**
 * FR-11.13: removes a helper: past assignments stay as history under their
 * name; contact details, notes and gear go; future assignments are dropped.
 */
export async function removeHelper(tx: DbOrTx, helperId: string, mergedIntoUserId?: string) {
  const now = new Date();
  await tx
    .delete(assignments)
    .where(and(eq(assignments.helperId, helperId), sql`${assignments.startsAt} > now()`));
  await tx.delete(helperGear).where(eq(helperGear.helperId, helperId));
  await tx
    .update(helpers)
    .set({
      removedAt: now,
      mobilePhone: null,
      notes: null,
      ...(mergedIntoUserId ? { mergedIntoUserId } : {}),
    })
    .where(eq(helpers.id, helperId));
}
