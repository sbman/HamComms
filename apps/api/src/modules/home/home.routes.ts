import {
  EVENT_STATUSES,
  GROUP_KINDS,
  type HomeData,
  type HomeSentInvitation,
} from '@hamcomms/shared';
import { and, asc, count, eq, gt, gte, inArray, isNull, notExists, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { requireActor } from '../../auth/auth.hooks.ts';
import { managedEventIds, visibleEventsWhere, type Actor } from '../../auth/permissions.ts';
import type { Database } from '../../db/client.ts';
import {
  eventInvitations,
  eventRequests,
  events,
  groupMembers,
  groups,
  invitations,
  users,
} from '../../db/schema/index.ts';
import type { RouteDeps } from '../../lib/deps.ts';
import { listEventSummaries } from '../events/events.service.ts';

const list = <T extends z.ZodType>(item: T) =>
  z.object({ items: z.array(item), total: z.number() });

const homeSchema = z.object({
  invitationsReceived: z.object({
    events: z.array(
      z.object({
        invitationId: z.string(),
        eventId: z.string(),
        eventName: z.string(),
        startDate: z.string(),
        endDate: z.string(),
        invitedBy: z.string().nullable(),
      }),
    ),
    groups: z.array(
      z.object({
        groupId: z.string(),
        groupName: z.string(),
        verifiedClub: z.boolean(),
        invitedBy: z.string().nullable(),
      }),
    ),
  }),
  eventsManaged: list(
    z.object({
      id: z.string(),
      name: z.string(),
      startDate: z.string(),
      endDate: z.string(),
      status: z.enum(EVENT_STATUSES),
      openPositions: z.number(),
      roles: z.array(z.string()),
    }),
  ),
  invitationsSent: list(
    z.object({
      kind: z.enum(['join', 'event', 'group']),
      id: z.string(),
      to: z.string(),
      for: z.string(),
      sentAt: z.string(),
      expiresAt: z.string().nullable(),
      link: z.string(),
    }),
  ),
  groups: list(
    z.object({
      id: z.string(),
      name: z.string(),
      kind: z.enum(GROUP_KINDS),
      role: z.enum(['member', 'manager']),
      waitingRequests: z.number().nullable(),
    }),
  ),
});

const today = () => new Date().toISOString().slice(0, 10);
/** The whole list; Home shows the first few with Show all (FR-22.8). */
const first = <T>(items: T[]) => ({ items, total: items.length });
const named = (u: { fullName: string; callsign: string | null }) =>
  u.callsign ? `${u.fullName} (${u.callsign})` : u.fullName;

/** FR-22.2: event and group invitations to the member that they haven't answered. */
async function invitationsReceived(db: Database, actor: Actor) {
  const inviter = alias(users, 'inviter');
  const eventRows = await db
    .select({
      invitationId: eventInvitations.id,
      eventId: events.id,
      eventName: events.name,
      startDate: events.startDate,
      endDate: events.endDate,
      inviterName: inviter.fullName,
      inviterCallsign: inviter.callsign,
    })
    .from(eventInvitations)
    .innerJoin(events, eq(events.id, eventInvitations.eventId))
    .leftJoin(inviter, eq(inviter.id, eventInvitations.invitedBy))
    .where(
      and(
        eq(eventInvitations.userId, actor.userId),
        isNull(eventInvitations.declinedAt),
        isNull(eventInvitations.withdrawnAt),
        isNull(events.archivedAt),
        gte(events.endDate, today()),
        visibleEventsWhere(actor),
        // Asking to work the event is the answer (FR-4.20).
        notExists(
          db
            .select({ one: sql`1` })
            .from(eventRequests)
            .where(
              and(
                eq(eventRequests.eventId, eventInvitations.eventId),
                eq(eventRequests.userId, actor.userId),
              ),
            ),
        ),
      ),
    )
    .orderBy(asc(events.startDate));
  const groupRows = await db
    .select({
      groupId: groups.id,
      groupName: groups.name,
      kind: groups.kind,
      inviterName: inviter.fullName,
      inviterCallsign: inviter.callsign,
    })
    .from(groupMembers)
    .innerJoin(groups, eq(groups.id, groupMembers.groupId))
    .leftJoin(inviter, eq(inviter.id, groupMembers.invitedBy))
    .where(
      and(
        eq(groupMembers.userId, actor.userId),
        eq(groupMembers.status, 'invited'),
        isNull(groups.suspendedAt),
      ),
    )
    .orderBy(asc(groups.name));
  const by = (r: { inviterName: string | null; inviterCallsign: string | null }) =>
    r.inviterName ? named({ fullName: r.inviterName, callsign: r.inviterCallsign }) : null;
  return {
    events: eventRows.map((r) => ({
      invitationId: r.invitationId,
      eventId: r.eventId,
      eventName: r.eventName,
      startDate: r.startDate,
      endDate: r.endDate,
      invitedBy: by(r),
    })),
    groups: groupRows.map((r) => ({
      groupId: r.groupId,
      groupName: r.groupName,
      verifiedClub: r.kind === 'club',
      invitedBy: by(r),
    })),
  };
}

/** FR-22.4: upcoming events the member manages or, as Event Organizer, is linked to. */
async function eventsManaged(db: Database, actor: Actor) {
  const ids = [...new Set([...managedEventIds(actor), ...actor.organizerEventIds])];
  if (ids.length === 0) return { items: [], total: 0 };
  const summaries = await listEventSummaries(
    db,
    actor,
    and(
      isNull(events.archivedAt),
      inArray(events.id, ids),
      gte(events.endDate, today()),
      visibleEventsWhere(actor),
    ),
    'soonest',
  );
  return first(
    summaries.map((e) => ({
      id: e.id,
      name: e.name,
      startDate: e.startDate,
      endDate: e.endDate,
      status: e.status,
      openPositions: e.openPositions,
      roles: e.myRoles,
    })),
  );
}

/**
 * FR-22.6: invitations the member sent that are still open: to join HamComms,
 * to work an event, and to join a group. Members appear by name and callsign,
 * never by email address (FR-8.5); new people by the address the member typed.
 */
async function invitationsSent(db: Database, actor: Actor) {
  const now = new Date();
  const sent: HomeSentInvitation[] = [];

  // Event invitations: to members until they ask to work it or decline; to new
  // people while their HamComms invitation is open.
  const invitee = alias(users, 'invitee');
  const eventRows = await db
    .select({
      id: eventInvitations.id,
      eventId: events.id,
      eventName: events.name,
      email: eventInvitations.email,
      userId: eventInvitations.userId,
      inviteeName: invitee.fullName,
      inviteeCallsign: invitee.callsign,
      sentAt: eventInvitations.createdAt,
      joinAccepted: invitations.acceptedAt,
      joinRevoked: invitations.revokedAt,
      joinExpires: invitations.expiresAt,
      requested: sql<boolean>`EXISTS (SELECT 1 FROM ${eventRequests} WHERE ${eventRequests.eventId} = ${eventInvitations.eventId} AND ${eventRequests.userId} = ${eventInvitations.userId})`,
    })
    .from(eventInvitations)
    .innerJoin(events, eq(events.id, eventInvitations.eventId))
    .leftJoin(invitee, eq(invitee.id, eventInvitations.userId))
    .leftJoin(invitations, eq(invitations.id, eventInvitations.invitationId))
    .where(
      and(
        eq(eventInvitations.invitedBy, actor.userId),
        isNull(eventInvitations.declinedAt),
        isNull(eventInvitations.withdrawnAt),
        isNull(events.archivedAt),
        gte(events.endDate, today()),
      ),
    );
  for (const r of eventRows) {
    const open = r.userId
      ? !r.requested
      : !r.joinAccepted && !r.joinRevoked && (r.joinExpires ?? now) > now;
    if (!open) continue;
    sent.push({
      kind: 'event',
      id: r.id,
      to:
        r.userId && r.inviteeName
          ? named({ fullName: r.inviteeName, callsign: r.inviteeCallsign })
          : r.email,
      for: r.eventName,
      sentAt: r.sentAt.toISOString(),
      expiresAt: null,
      link: `/events/${r.eventId}/invitations`,
    });
  }

  // Invitations to join HamComms, including those that also invite to a group;
  // ones made for an event invitation are listed above.
  const group = alias(groups, 'invited_group');
  const joinRows = await db
    .select({
      id: invitations.id,
      email: invitations.email,
      role: invitations.role,
      groupId: invitations.groupId,
      groupName: group.name,
      sentAt: invitations.createdAt,
      expiresAt: invitations.expiresAt,
    })
    .from(invitations)
    .leftJoin(group, eq(group.id, invitations.groupId))
    .where(
      and(
        eq(invitations.invitedBy, actor.userId),
        isNull(invitations.acceptedAt),
        isNull(invitations.revokedAt),
        gt(invitations.expiresAt, now),
        notExists(
          db
            .select({ one: sql`1` })
            .from(eventInvitations)
            .where(eq(eventInvitations.invitationId, invitations.id)),
        ),
      ),
    );
  for (const r of joinRows)
    sent.push({
      kind: r.groupId ? 'group' : 'join',
      id: r.id,
      to: r.email,
      for: r.groupName ?? (r.role === 'organizer' ? 'HamComms, as Event Organizer' : 'HamComms'),
      sentAt: r.sentAt.toISOString(),
      expiresAt: r.expiresAt.toISOString(),
      link: r.groupId ? `/groups/${r.groupId}` : '/admin/invitations',
    });

  // Group invitations to members, until they accept.
  const memberRows = await db
    .select({
      groupId: groups.id,
      groupName: groups.name,
      userId: groupMembers.userId,
      inviteeName: invitee.fullName,
      inviteeCallsign: invitee.callsign,
      sentAt: groupMembers.createdAt,
    })
    .from(groupMembers)
    .innerJoin(groups, eq(groups.id, groupMembers.groupId))
    .innerJoin(invitee, eq(invitee.id, groupMembers.userId))
    .where(and(eq(groupMembers.invitedBy, actor.userId), eq(groupMembers.status, 'invited')));
  for (const r of memberRows)
    sent.push({
      kind: 'group',
      id: `${r.groupId}:${r.userId}`,
      to: named({ fullName: r.inviteeName, callsign: r.inviteeCallsign }),
      for: r.groupName,
      sentAt: r.sentAt.toISOString(),
      expiresAt: null,
      link: `/groups/${r.groupId}`,
    });

  sent.sort((a, b) => b.sentAt.localeCompare(a.sentAt));
  return first(sent);
}

/** FR-22.7: the member's groups, with waiting requests to join for Group Managers. */
async function myGroups(db: Database, actor: Actor) {
  const rows = await db
    .select({ id: groups.id, name: groups.name, kind: groups.kind, role: groupMembers.role })
    .from(groupMembers)
    .innerJoin(groups, eq(groups.id, groupMembers.groupId))
    .where(and(eq(groupMembers.userId, actor.userId), eq(groupMembers.status, 'active')))
    .orderBy(asc(sql`lower(${groups.name})`));
  const managed = rows.filter((r) => (actor.managedGroupIds ?? []).includes(r.id)).map((r) => r.id);
  const waiting = new Map<string, number>();
  if (managed.length)
    for (const w of await db
      .select({ groupId: groupMembers.groupId, n: count() })
      .from(groupMembers)
      .where(and(inArray(groupMembers.groupId, managed), eq(groupMembers.status, 'pending')))
      .groupBy(groupMembers.groupId))
      waiting.set(w.groupId, Number(w.n));
  return first(
    rows.map((r) => ({
      id: r.id,
      name: r.name,
      kind: r.kind,
      role: r.role,
      waitingRequests: managed.includes(r.id) ? (waiting.get(r.id) ?? 0) : null,
    })),
  );
}

/** FR-22.1–FR-22.8: everything on the member's Home page that has no endpoint of its own. */
export const homeRoutes: FastifyPluginAsyncZod<RouteDeps> = async (app, { db }) => {
  app.get(
    '/home',
    {
      config: { access: 'authenticated' },
      schema: {
        tags: ['home'],
        summary:
          'Invitations received and sent, events managed and groups, for the Home page (FR-22)',
        response: { 200: homeSchema },
      },
    },
    async (request): Promise<HomeData> => {
      const actor = requireActor(request);
      return {
        invitationsReceived: await invitationsReceived(db, actor),
        eventsManaged: await eventsManaged(db, actor),
        invitationsSent: await invitationsSent(db, actor),
        groups: await myGroups(db, actor),
      };
    },
  );
};
