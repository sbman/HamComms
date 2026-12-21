import { EVENT_VISIBILITY_LABELS, mapLink, OSM_ATTRIBUTION, regionLabel } from '@hamcomms/shared';
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { Button, Panel } from '../../components/ui/index.ts';
import { api } from '../../lib/api.ts';
import { useSession } from '../../lib/auth.ts';
import { formatEventDates, timeZoneAbbreviation } from '../../lib/format.ts';
import { useEventChange } from '../../lib/events.ts';
import { EventAdminActions } from './event-admin.tsx';
import { InvitationNotice, SuspensionSection, TransferSection } from './event-ownership.tsx';
import { ContactsSection, CoordinatorsSection, OrganizersSection } from './event-people.tsx';
import { eventFormValues } from './event-form.ts';
import { EventForm, PersonLine, Section, type EventInput } from './event-parts.tsx';
import { useCurrentEvent } from './event-context.ts';
import { GroupLink } from '../groups/group-parts.tsx';
import { PublicSummaryPreview } from './PublicSummaryPreview.tsx';
import { RequestToWork } from './EventRequestPage.tsx';

function Detail({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5 sm:flex-row sm:gap-4">
      <dt className="label-caps sm:w-44 sm:shrink-0">{term}</dt>
      <dd>{children}</dd>
    </div>
  );
}

/** Event details (FR-4.3–4.6), contacts (FR-4.5) and role holders (FR-1.5–1.11). */
export function EventOverviewPage() {
  const event = useCurrentEvent();
  const { data: user } = useSession();
  const [editing, setEditing] = useState(false);
  const save = useEventChange(event.id, (details: EventInput) =>
    api(`/api/v1/events/${event.id}`, { method: 'PUT', body: details }),
  );
  const zone = timeZoneAbbreviation(event.timeZone, event.startDate);

  return (
    <div className="grid max-w-5xl gap-10 xl:grid-cols-2">
      <div className="flex flex-col gap-10">
        <InvitationNotice event={event} />
        {user?.kind === 'operator' && !event.archived && <RequestToWork onOverview />}
        <Section
          title="Details"
          action={
            event.permissions.manage &&
            !editing && (
              <Button variant="secondary" onClick={() => setEditing(true)}>
                Edit details
              </Button>
            )
          }
        >
          {editing ? (
            <EventForm
              initial={eventFormValues(event)}
              currentTypeName={event.eventTypeName}
              currentVisibleGroup={event.visibleGroup}
              canCancel={event.permissions.administer}
              submitLabel="Save details"
              onSave={async (details) => {
                await save.mutateAsync(details);
                setEditing(false);
              }}
              onCancel={() => setEditing(false)}
            />
          ) : (
            <dl className="flex flex-col gap-3">
              <Detail term="Dates">{formatEventDates(event.startDate, event.endDate)}</Detail>
              <Detail term="Time zone">
                {event.timeZone.replaceAll('_', ' ')} ({zone})
              </Detail>
              <Detail term="Kind of event">{event.eventTypeName}</Detail>
              <Detail term="Venue">{event.venue ?? 'Not set'}</Detail>
              <Detail term="Place">
                {event.location ?? 'Not set'}
                {mapLink(event) && (
                  <>
                    {' · '}
                    <a
                      className="focus-ring text-accent-text underline"
                      href={mapLink(event)!}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Map <span className="sr-only">(opens in a new tab)</span>
                    </a>
                  </>
                )}
                {event.geocoded && (
                  <span className="block text-xs text-text-soft">{OSM_ATTRIBUTION}</span>
                )}
              </Detail>
              <Detail term="Region">{regionLabel(event) ?? 'Not set'}</Detail>
              <Detail term="Who can see it">
                {EVENT_VISIBILITY_LABELS[event.visibility]}
                {event.visibleGroup && (
                  <>
                    {': '}
                    <GroupLink group={event.visibleGroup} />
                  </>
                )}
                {event.visibility === 'public' &&
                  !event.publicListing &&
                  ' (not on the public page)'}
              </Detail>
              <Detail term="Tracking method">{event.trackingMethod ?? 'Not set'}</Detail>
              <Detail term={event.ownerGroup ? 'Run by' : 'Event Administrator'}>
                {event.ownerGroup ? (
                  <GroupLink group={event.ownerGroup} />
                ) : event.owner ? (
                  <PersonLine person={event.owner} />
                ) : (
                  'None (read-only)'
                )}
              </Detail>
              {event.earlierYears.length > 0 && (
                <Detail term="Earlier years">
                  <ul className="flex flex-col gap-1">
                    {event.earlierYears.map((e) => (
                      <li key={e.id}>
                        <Link
                          to={`/events/${e.id}`}
                          className="focus-ring text-accent-text underline"
                        >
                          {e.name}
                        </Link>{' '}
                        <span className="font-readout text-sm text-label">{e.startDate}</span>
                      </li>
                    ))}
                  </ul>
                </Detail>
              )}
              <Detail term="Stations">
                {event.stationCount} {event.stationCount === 1 ? 'station' : 'stations'},{' '}
                {event.slotCount} operator {event.slotCount === 1 ? 'slot' : 'slots'}
              </Detail>
            </dl>
          )}
        </Section>
        <ContactsSection event={event} />
        {event.permissions.manage && <PublicSummaryPreview eventId={event.id} />}
        {event.permissions.administer && (
          <Panel heading="Download as CSV">
            <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
              {(['events', 'assignments', 'operators'] as const).map((kind) => (
                <a
                  key={kind}
                  href={`/api/v1/admin/export/${kind}.csv?eventId=${event.id}`}
                  className="focus-ring text-accent-text underline"
                >
                  {kind === 'events'
                    ? 'Event'
                    : kind === 'assignments'
                      ? 'Assignments'
                      : 'Operators'}
                </a>
              ))}
            </p>
          </Panel>
        )}
        <p className="text-sm">
          <Link
            to={`/report?type=event&id=${event.id}&name=${encodeURIComponent(event.name)}`}
            className="focus-ring text-accent-text underline"
          >
            Report this event to the Administrators
          </Link>
        </p>
      </div>
      <div className="flex flex-col gap-10">
        <CoordinatorsSection event={event} />
        {event.permissions.manage && <OrganizersSection event={event} />}
        {(event.permissions.administer || event.permissions.archive) && (
          <EventAdminActions event={event} nextYear={nextYearDate(event.startDate)} />
        )}
        {event.permissions.transfer && <TransferSection event={event} />}
        {event.permissions.suspend && <SuspensionSection event={event} />}
      </div>
    </div>
  );
}

/** The same date a year later, as a starting point for copying an event. */
function nextYearDate(startDate: string): string {
  const date = new Date(`${startDate}T12:00:00Z`);
  date.setUTCFullYear(date.getUTCFullYear() + 1);
  return date.toISOString().slice(0, 10);
}
