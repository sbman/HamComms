import type {
  GearCategory,
  GearItem,
  gearItemSchema,
  Profile,
  profileUpdateSchema,
  PublicSettings,
  SessionUser,
} from '@hamcomms/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { z } from 'zod';
import { api } from './api.ts';
import { SESSION_KEY } from './auth.ts';

export type ProfileChanges = z.input<typeof profileUpdateSchema> & { email?: string };
export type GearInput = z.output<typeof gearItemSchema>;

export const PROFILE_KEY = ['profile'] as const;
export const GEAR_KEY = ['gear'] as const;
export const GEAR_CATEGORIES_KEY = ['gear-categories'] as const;

export function useSettings() {
  return useQuery({
    queryKey: ['settings'],
    queryFn: ({ signal }) => api<PublicSettings>('/api/v1/settings', { signal }),
    staleTime: 5 * 60_000,
  });
}

export function useProfile() {
  return useQuery({
    queryKey: PROFILE_KEY,
    queryFn: async ({ signal }) =>
      (await api<{ profile: Profile }>('/api/v1/profile', { signal })).profile,
  });
}

/** Keeps the signed-in user's summary in step with profile changes (name, callsign, sharing, theme). */
function syncSession(queryClient: ReturnType<typeof useQueryClient>, profile: Profile) {
  queryClient.setQueryData<SessionUser | null>(SESSION_KEY, (user) =>
    user && user.id === profile.id
      ? {
          ...user,
          fullName: profile.fullName,
          callsign: profile.callsign,
          contactSharing: profile.contactSharing,
          themePreference: profile.themePreference,
        }
      : user,
  );
}

/** Updates your own profile (FR-7.5). */
export function useUpdateProfile() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (changes: ProfileChanges) =>
      api<{ profile: Profile }>('/api/v1/profile', { method: 'PATCH', body: changes }),
    onSuccess: ({ profile }) => {
      queryClient.setQueryData(PROFILE_KEY, profile);
      syncSession(queryClient, profile);
    },
  });
}

export function useGearCategories({ includeRetired = false } = {}) {
  return useQuery({
    queryKey: [...GEAR_CATEGORIES_KEY, includeRetired],
    queryFn: async ({ signal }) =>
      (
        await api<{ categories: GearCategory[] }>(
          `/api/v1/gear-categories${includeRetired ? '?all=true' : ''}`,
          { signal },
        )
      ).categories,
    staleTime: 5 * 60_000,
  });
}

export function useGear() {
  return useQuery({
    queryKey: GEAR_KEY,
    queryFn: async ({ signal }) =>
      (await api<{ items: GearItem[] }>('/api/v1/gear', { signal })).items,
  });
}

export function useSaveGear() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, item }: { id?: string; item: GearInput }) =>
      id
        ? api(`/api/v1/gear/${id}`, { method: 'PUT', body: item })
        : api('/api/v1/gear', { method: 'POST', body: item }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: GEAR_KEY }),
  });
}

export function useDeleteGear() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api(`/api/v1/gear/${id}`, { method: 'DELETE' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: GEAR_KEY }),
  });
}
