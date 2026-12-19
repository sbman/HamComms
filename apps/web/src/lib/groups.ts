import type {
  ClubApplicationView,
  EventSummary,
  GroupDetail,
  GroupMemberView,
  GroupSummary,
  HelperHistoryEntry,
  HelperMatchView,
  HelperView,
} from '@hamcomms/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from './api.ts';
import { SESSION_KEY } from './auth.ts';
import { EVENTS_KEY } from './events.ts';

export const GROUPS_KEY = ['groups'] as const;
export const groupKey = (id: string) => ['group', id] as const;

/** The group directory, or the viewer's own groups (FR-17.8). */
export function useGroups(options: { q?: string; mine?: boolean } = {}) {
  const params = new URLSearchParams();
  if (options.q) params.set('q', options.q);
  if (options.mine) params.set('mine', 'true');
  const query = params.toString();
  return useQuery({
    queryKey: [...GROUPS_KEY, options],
    queryFn: async ({ signal }) =>
      (
        await api<{ groups: GroupSummary[] }>(`/api/v1/groups${query ? `?${query}` : ''}`, {
          signal,
        })
      ).groups,
  });
}

/** Groups the viewer manages: for an event's owner and Group visibility (FR-17.10, FR-4.19). */
export function useManagedGroups(enabled = true) {
  const mine = useGroups({ mine: true });
  return {
    ...mine,
    data: enabled
      ? (mine.data ?? []).filter(
          (g) =>
            g.myMembership?.role === 'manager' &&
            g.myMembership.status === 'active' &&
            !g.suspended,
        )
      : [],
  };
}

export function useGroup(id: string) {
  return useQuery({
    queryKey: groupKey(id),
    queryFn: async ({ signal }) =>
      (await api<{ group: GroupDetail }>(`/api/v1/groups/${id}`, { signal })).group,
  });
}

export function useGroupMembers(id: string, enabled: boolean) {
  return useQuery({
    queryKey: [...groupKey(id), 'members'],
    enabled,
    queryFn: async ({ signal }) =>
      (await api<{ members: GroupMemberView[] }>(`/api/v1/groups/${id}/members`, { signal }))
        .members,
  });
}

export function useGroupEvents(id: string) {
  return useQuery({
    queryKey: [...groupKey(id), 'events'],
    queryFn: async ({ signal }) =>
      (await api<{ events: EventSummary[] }>(`/api/v1/groups/${id}/events`, { signal })).events,
  });
}

/**
 * A change to a group. Afterwards the group, the directory, the session (the
 * viewer's groups decide what they see) and the event lists are refreshed.
 */
export function useGroupChange<T, R = unknown>(
  id: string | null,
  change: (input: T) => Promise<R>,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: change,
    onSuccess: async () => {
      await Promise.all([
        ...(id ? [queryClient.invalidateQueries({ queryKey: groupKey(id) })] : []),
        queryClient.invalidateQueries({ queryKey: GROUPS_KEY }),
        queryClient.invalidateQueries({ queryKey: SESSION_KEY }),
        queryClient.invalidateQueries({ queryKey: EVENTS_KEY }),
      ]);
    },
  });
}

/** Club applications, for Administrators (FR-17.21). */
export function useClubApplications(all = false) {
  return useQuery({
    queryKey: ['club-applications', all],
    queryFn: async ({ signal }) =>
      (
        await api<{ applications: ClubApplicationView[] }>(
          `/api/v1/admin/club-applications${all ? '?all=true' : ''}`,
          { signal },
        )
      ).applications,
  });
}

export function useClubApplication(id: string) {
  return useQuery({
    queryKey: ['club-application', id],
    queryFn: async ({ signal }) =>
      (
        await api<{ application: ClubApplicationView }>(`/api/v1/admin/club-applications/${id}`, {
          signal,
        })
      ).application,
  });
}

export function useClubApplicationChange<T>(id: string, change: (input: T) => Promise<unknown>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: change,
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['club-application', id] }),
        queryClient.invalidateQueries({ queryKey: ['club-applications'] }),
        queryClient.invalidateQueries({ queryKey: GROUPS_KEY }),
      ]);
    },
  });
}

const MEMBERSHIP_TEXT = {
  active: { manager: 'You manage it', member: 'You’re a member' },
  pending: 'You asked to join',
  invited: 'You’re invited',
} as const;

/** The viewer's part in a group, in words. */
export function membershipText(group: GroupSummary): string | null {
  const m = group.myMembership;
  if (!m) return null;
  return m.status === 'active' ? MEMBERSHIP_TEXT.active[m.role] : MEMBERSHIP_TEXT[m.status];
}

/** A group's helpers who aren't on HamComms (FR-11.8, FR-11.9). */
export function useHelpers(groupId: string, enabled: boolean) {
  return useQuery({
    queryKey: [...groupKey(groupId), 'helpers'],
    enabled,
    queryFn: async ({ signal }) =>
      (await api<{ helpers: HelperView[] }>(`/api/v1/groups/${groupId}/helpers`, { signal }))
        .helpers,
  });
}

/** FR-11.12: where a helper has worked. */
export function useHelperHistory(groupId: string, helperId: string | null) {
  return useQuery({
    queryKey: [...groupKey(groupId), 'helpers', helperId, 'history'],
    enabled: helperId !== null,
    queryFn: async ({ signal }) =>
      (
        await api<{ entries: HelperHistoryEntry[] }>(
          `/api/v1/groups/${groupId}/helpers/${helperId}/history`,
          { signal },
        )
      ).entries,
  });
}

/** FR-14.7: new members who may be the group's helpers, for its Group Managers. */
export function useHelperMatches(groupId: string, enabled: boolean) {
  return useQuery({
    queryKey: [...groupKey(groupId), 'helper-matches'],
    enabled,
    queryFn: async ({ signal }) =>
      (
        await api<{ matches: HelperMatchView[] }>(`/api/v1/groups/${groupId}/helper-matches`, {
          signal,
        })
      ).matches,
  });
}
