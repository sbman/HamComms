import type {
  ArchiveList,
  ArchiveType,
  AuditEntryView,
  Branding,
  OrganizationSettingsView,
  EventStatus,
  settingsSchema,
} from '@hamcomms/shared';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { z } from 'zod';
import { api } from './api.ts';
import { EVENTS_KEY } from './events.ts';

const qs = (values: Record<string, string | number | undefined>) => {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(values))
    if (v !== undefined && v !== '') params.set(k, String(v));
  const text = params.toString();
  return text ? `?${text}` : '';
};

export interface ArchiveFilters {
  type: ArchiveType;
  q?: string;
  from?: string;
  until?: string;
  page?: number;
}

/** Archived events, accounts or reports (FR-15.4). */
export function useArchive(filters: ArchiveFilters) {
  return useQuery({
    queryKey: ['archive', filters],
    placeholderData: keepPreviousData,
    queryFn: ({ signal }) =>
      api<ArchiveList>(`/api/v1/admin/archive${qs({ ...filters })}`, { signal }),
  });
}

/** Events not archived yet, optionally only completed ones that ended before a date (FR-15.7). */
export function useEventsToArchive(completedBefore?: string) {
  return useQuery({
    queryKey: ['archive', 'candidates', completedBefore ?? null],
    placeholderData: keepPreviousData,
    queryFn: async ({ signal }) =>
      (
        await api<{
          events: {
            id: string;
            name: string;
            startDate: string;
            endDate: string;
            status: EventStatus;
          }[];
        }>(`/api/v1/admin/archive/events-to-archive${qs({ completedBefore })}`, { signal })
      ).events,
  });
}

/** Archive or unarchive; everything that lists events, people or reports is refreshed. */
export function useArchiveChange() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { type: ArchiveType; ids: string[]; archived: boolean }) =>
      api<{ changed: number }>('/api/v1/admin/archive', { method: 'POST', body: input }),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ['archive'] }),
        queryClient.invalidateQueries({ queryKey: EVENTS_KEY }),
        queryClient.invalidateQueries({ queryKey: ['users'] }),
        queryClient.invalidateQueries({ queryKey: ['operators'] }),
        queryClient.invalidateQueries({ queryKey: ['reports'] }),
        queryClient.invalidateQueries({ queryKey: ['audit'] }),
      ]),
  });
}

export interface AuditFilters {
  entityType?: string;
  action?: string;
  from?: string;
  until?: string;
  page?: number;
}

/** The audit log, newest first (FR-16.3). */
export function useAudit(filters: AuditFilters) {
  return useQuery({
    queryKey: ['audit', filters],
    placeholderData: keepPreviousData,
    queryFn: ({ signal }) =>
      api<{ entries: AuditEntryView[]; total: number; page: number; pageSize: number }>(
        `/api/v1/admin/audit${qs({ ...filters })}`,
        { signal },
      ),
  });
}

export type SettingsInput = z.input<typeof settingsSchema>;
const SETTINGS_KEY = ['admin', 'settings'] as const;
export const BRANDING_KEY = ['branding'] as const;

/** All organization settings, for Administrators (NFR-3.5). */
export function useAdminSettings() {
  const queryClient = useQueryClient();
  const refresh = (data: OrganizationSettingsView) => {
    queryClient.setQueryData(SETTINGS_KEY, data);
    // Refresh the rest in the background; a failed refetch shouldn't hold up the save.
    void Promise.all([
      queryClient.invalidateQueries({ queryKey: BRANDING_KEY }),
      queryClient.invalidateQueries({ queryKey: ['settings'] }),
      queryClient.invalidateQueries({ queryKey: ['audit'] }),
    ]);
  };
  return {
    settings: useQuery({
      queryKey: SETTINGS_KEY,
      queryFn: ({ signal }) => api<OrganizationSettingsView>('/api/v1/admin/settings', { signal }),
    }),
    save: useMutation({
      mutationFn: (input: SettingsInput) =>
        api<OrganizationSettingsView>('/api/v1/admin/settings', { method: 'PUT', body: input }),
      onSuccess: refresh,
    }),
    uploadLogo: useMutation({
      mutationFn: (file: File) => {
        const body = new FormData();
        body.append('file', file);
        return api<OrganizationSettingsView>('/api/v1/admin/settings/logo', {
          method: 'POST',
          body,
        });
      },
      onSuccess: refresh,
    }),
    removeLogo: useMutation({
      mutationFn: () =>
        api<OrganizationSettingsView>('/api/v1/admin/settings/logo', { method: 'DELETE' }),
      onSuccess: refresh,
    }),
  };
}

/** The organization's name and logo, for every page, signed in or not. */
export function useBranding() {
  return useQuery({
    queryKey: BRANDING_KEY,
    staleTime: 5 * 60_000,
    queryFn: ({ signal }) => api<Branding>('/api/v1/branding', { signal }),
  });
}
