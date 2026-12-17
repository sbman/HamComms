import type {
  ReportDetail,
  ReportFile,
  ReportList,
  ReportOptions,
  reportSchema,
  reportUpdateSchema,
} from '@hamcomms/shared';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { z } from 'zod';
import { api } from './api.ts';

export type ReportInput = z.input<typeof reportSchema>;
export type ReportUpdate = z.input<typeof reportUpdateSchema>;
export interface ReportFilterValues {
  eventId?: string;
  stationId?: string;
  authorId?: string;
  from?: string;
  until?: string;
  q?: string;
  page?: number;
}

const REPORTS_KEY = ['reports'] as const;

const queryString = (filters: ReportFilterValues) => {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters))
    if (value !== undefined && value !== '') params.set(key, String(value));
  const text = params.toString();
  return text ? `?${text}` : '';
};

/** Browse and search reports (FR-13.6). */
export function useReports(filters: ReportFilterValues, enabled = true) {
  return useQuery({
    queryKey: [...REPORTS_KEY, 'list', filters],
    enabled,
    placeholderData: keepPreviousData,
    queryFn: ({ signal }) => api<ReportList>(`/api/v1/reports${queryString(filters)}`, { signal }),
  });
}

/** Events, stations and authors with reports, for the filter lists. */
export function useReportFilters(eventId?: string) {
  return useQuery({
    queryKey: [...REPORTS_KEY, 'filters', eventId ?? null],
    placeholderData: keepPreviousData,
    queryFn: ({ signal }) =>
      api<{
        events: { id: string; name: string; startDate: string }[];
        stations: { id: string; label: string }[];
        authors: { id: string; fullName: string; callsign: string | null }[];
      }>(`/api/v1/reports/filters${queryString({ eventId })}`, { signal }),
  });
}

export function useReport(id: string) {
  return useQuery({
    queryKey: [...REPORTS_KEY, 'detail', id],
    queryFn: ({ signal }) => api<ReportDetail>(`/api/v1/reports/${id}`, { signal }),
  });
}

/** What you can report on for an event (FR-13.1, FR-13.3, FR-13.7). */
export function useReportOptions(eventId: string, enabled = true) {
  return useQuery({
    queryKey: [...REPORTS_KEY, 'options', eventId],
    enabled,
    queryFn: ({ signal }) =>
      api<ReportOptions>(`/api/v1/events/${eventId}/report-options`, { signal }),
  });
}

/** Write, change and attach; every change refreshes the report lists. */
export function useReportActions() {
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries({ queryKey: REPORTS_KEY });
  return {
    create: useMutation({
      mutationFn: ({ eventId, ...input }: ReportInput & { eventId: string }) =>
        api<{ id: string }>(`/api/v1/events/${eventId}/reports`, { method: 'POST', body: input }),
      onSuccess: refresh,
    }),
    update: useMutation({
      mutationFn: ({ id, ...input }: ReportUpdate & { id: string }) =>
        api(`/api/v1/reports/${id}`, { method: 'PUT', body: input }),
      onSuccess: refresh,
    }),
    attach: useMutation({
      mutationFn: ({ id, file }: { id: string; file: File }) => {
        const body = new FormData();
        body.append('file', file);
        return api<ReportFile>(`/api/v1/reports/${id}/files`, { method: 'POST', body });
      },
      onSuccess: refresh,
    }),
    detach: useMutation({
      mutationFn: ({ id, fileId }: { id: string; fileId: string }) =>
        api(`/api/v1/reports/${id}/files/${fileId}`, { method: 'DELETE' }),
      onSuccess: refresh,
    }),
  };
}
