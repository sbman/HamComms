import type { EventDetail, EventSummary } from '@hamcomms/shared';

export const TEST_EVENT_ID = '0198a000-0000-7000-8000-0000000000a1';
export const FOOT_RACE = '0198a000-0000-7000-8000-0000000000f1';
export const PARADE = '0198a000-0000-7000-8000-0000000000f2';

/** The event types list as the API returns it. */
export const EVENT_TYPES = {
  types: [
    { id: FOOT_RACE, name: 'Foot race', sortOrder: 10, archived: false },
    { id: PARADE, name: 'Parade', sortOrder: 20, archived: false },
  ],
};

/** An event in a list (made-up data). */
export function eventSummary(overrides: Partial<EventSummary> = {}): EventSummary {
  return {
    id: TEST_EVENT_ID,
    name: 'Ridgeline 100K',
    startDate: '2027-06-14',
    endDate: '2027-06-14',
    timeZone: 'America/Denver',
    venue: 'Ridgeline Trailhead',
    status: 'open',
    stationCount: 1,
    slotCount: 2,
    myRoles: [],
    myRequest: null,
    suspended: false,
    eventTypeName: 'Foot race',
    countryCode: 'US',
    regionName: 'Colorado',
    county: null,
    locality: null,
    visibility: 'public',
    ownerGroup: null,
    visibleGroup: null,
    invited: false,
    assigned: false,
    distanceKm: null,
    openPositions: 0,
    gearNeeded: [],
    ...overrides,
  };
}

/** An event's page data; an operator's view unless permissions are given. */
export function eventDetail(overrides: Partial<EventDetail> = {}): EventDetail {
  return {
    ...eventSummary(),
    eventTypeId: FOOT_RACE,
    location: null,
    latitude: null,
    longitude: null,
    regionCode: 'US-CO',
    geocoded: false,
    publicListing: true,
    reportsShared: false,
    earlierYears: [],
    trackingMethod: null,
    archived: false,
    owner: { id: 'owner-1', fullName: 'Ellis Eventadmin', callsign: 'N1EVA' },
    suspension: null,
    transfer: null,
    contacts: [],
    coordinators: [],
    organizers: [],
    permissions: {
      manage: false,
      administer: false,
      linkOrganizers: false,
      archive: false,
      transfer: false,
      suspend: false,
      viewStaffing: false,
      viewTeam: false,
    },
    ...overrides,
  };
}

/** Everything an event's Event Administrator may do. */
export const OWNER_PERMISSIONS: EventDetail['permissions'] = {
  manage: true,
  administer: true,
  linkOrganizers: true,
  archive: true,
  transfer: true,
  suspend: false,
  viewStaffing: true,
  viewTeam: true,
};
