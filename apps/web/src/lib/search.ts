import type {
  DistanceUnit,
  EventSummary,
  OperatorSearchResult,
  PlaceMatch,
  PublicEventSummary,
} from '@hamcomms/shared';
import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query';
import { api } from './api.ts';
import { EVENTS_KEY, eventKey } from './events.ts';
import { useProfile } from './profile.ts';

/** Countries that measure road distances in miles. */
const MILE_COUNTRIES = new Set(['US', 'GB', 'LR', 'MM']);

/** Miles or kilometres from the browser's language setting (FR-7.12). */
export function browserDistanceUnit(): DistanceUnit {
  try {
    const region = new Intl.Locale(navigator.language).maximize().region ?? '';
    return MILE_COUNTRIES.has(region) ? 'mi' : 'km';
  } catch {
    return 'km';
  }
}

/** The member's choice, or the browser's (FR-7.12). */
export function useDistanceUnit(): DistanceUnit {
  const profile = useProfile();
  return profile.data?.distanceUnit ?? browserDistanceUnit();
}

/** Event search (FR-19.1): the query string the events page keeps in its address. */
export function useEventSearch(params: URLSearchParams) {
  const query = params.toString();
  return useQuery({
    queryKey: [...EVENTS_KEY, 'search', query],
    placeholderData: keepPreviousData,
    queryFn: ({ signal }) =>
      api<{ events: EventSummary[]; origin: 'home' | 'place' | null }>(
        `/api/v1/events${query ? `?${query}` : ''}`,
        { signal },
      ),
  });
}

/** The public landing page's summaries (FR-20.2, FR-20.4). */
export function usePublicEvents(filters: { region?: string; type?: string; gear?: string }) {
  const params = new URLSearchParams(
    Object.entries(filters).filter((entry): entry is [string, string] => !!entry[1]),
  ).toString();
  return useQuery({
    queryKey: ['public-events', params],
    placeholderData: keepPreviousData,
    queryFn: async ({ signal }) =>
      (
        await api<{ events: PublicEventSummary[] }>(
          `/api/v1/public/events${params ? `?${params}` : ''}`,
          { signal },
        )
      ).events,
  });
}

/** FR-4.15: an event's public summary as visitors see it. */
export function usePublicSummaryPreview(eventId: string, enabled: boolean) {
  return useQuery({
    queryKey: [...eventKey(eventId), 'public-summary'],
    enabled,
    queryFn: ({ signal }) =>
      api<{ summary: PublicEventSummary; listed: boolean; reason: string | null }>(
        `/api/v1/events/${eventId}/public-summary`,
        { signal },
      ),
  });
}

/** FR-8.5: opted-in operators near an event. */
export function useOperatorSearch(
  eventId: string,
  filters: { withinKm: number; categoryId: string } | null,
) {
  const params = filters
    ? new URLSearchParams({
        eventId,
        within: String(Math.round(filters.withinKm)),
        ...(filters.categoryId ? { categoryId: filters.categoryId } : {}),
      }).toString()
    : '';
  return useQuery({
    queryKey: ['operator-search', params],
    enabled: filters !== null,
    queryFn: async ({ signal }) =>
      (
        await api<{ operators: OperatorSearchResult[] }>(`/api/v1/operators/search?${params}`, {
          signal,
        })
      ).operators,
  });
}

/** FR-3.7: a home location lookup while accepting an invitation. */
export function useInvitationPlaceLookup(token: string) {
  return useMutation({
    mutationFn: async (query: string) =>
      (
        await api<{ places: PlaceMatch[] }>('/api/v1/places/lookup-for-invitation', {
          method: 'POST',
          body: { token, query },
        })
      ).places,
  });
}

/** A place match as a home location (FR-7.11): the server rounds the point. */
export const toHomeLocation = (place: PlaceMatch) => ({
  label: place.label,
  latitude: place.latitude,
  longitude: place.longitude,
  countryCode: place.countryCode,
  regionName: place.regionName,
  county: place.county,
});
