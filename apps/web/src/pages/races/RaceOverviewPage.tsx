import { useState, type ReactNode } from 'react';
import { Button } from '../../components/ui/index.ts';
import { api } from '../../lib/api.ts';
import { formatRaceDates, timeZoneAbbreviation } from '../../lib/format.ts';
import { useRaceChange } from '../../lib/races.ts';
import { RaceAdminActions } from './race-admin.tsx';
import { ContactsSection, CoordinatorsSection, OrganizersSection } from './race-people.tsx';
import { RaceForm, Section, type RaceInput } from './race-parts.tsx';
import { useCurrentRace } from './race-context.ts';

function Detail({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5 sm:flex-row sm:gap-4">
      <dt className="label-caps sm:w-44 sm:shrink-0">{term}</dt>
      <dd>{children}</dd>
    </div>
  );
}

/** Race details (FR-4.3–4.6), contacts (FR-4.5) and role holders (FR-1.5–1.11). */
export function RaceOverviewPage() {
  const race = useCurrentRace();
  const [editing, setEditing] = useState(false);
  const save = useRaceChange(race.id, (details: RaceInput) =>
    api(`/api/v1/races/${race.id}`, { method: 'PUT', body: details }),
  );
  const zone = timeZoneAbbreviation(race.timeZone, race.startDate);

  return (
    <div className="grid max-w-5xl gap-10 xl:grid-cols-2">
      <div className="flex flex-col gap-10">
        <Section
          title="Details"
          action={
            race.permissions.manage &&
            !editing && (
              <Button variant="secondary" onClick={() => setEditing(true)}>
                Edit details
              </Button>
            )
          }
        >
          {editing ? (
            <RaceForm
              initial={{
                name: race.name,
                startDate: race.startDate,
                endDate: race.endDate,
                timeZone: race.timeZone,
                venue: race.venue ?? '',
                trackingSystem: race.trackingSystem ?? '',
                status: race.status,
              }}
              canCancel={race.permissions.administer}
              submitLabel="Save details"
              onSave={async (details) => {
                await save.mutateAsync(details);
                setEditing(false);
              }}
              onCancel={() => setEditing(false)}
            />
          ) : (
            <dl className="lcd flex flex-col gap-3 p-4">
              <Detail term="Dates">{formatRaceDates(race.startDate, race.endDate)}</Detail>
              <Detail term="Time zone">
                {race.timeZone.replaceAll('_', ' ')} ({zone})
              </Detail>
              <Detail term="Venue">{race.venue ?? 'Not set'}</Detail>
              <Detail term="Tracking system">{race.trackingSystem ?? 'Not set'}</Detail>
              <Detail term="Stations">
                {race.stationCount} {race.stationCount === 1 ? 'station' : 'stations'},{' '}
                {race.slotCount} operator {race.slotCount === 1 ? 'slot' : 'slots'}
              </Detail>
            </dl>
          )}
        </Section>
        <ContactsSection race={race} />
      </div>
      <div className="flex flex-col gap-10">
        <CoordinatorsSection race={race} />
        {race.permissions.manage && <OrganizersSection race={race} />}
        {race.permissions.administer && (
          <RaceAdminActions race={race} nextYear={nextYearDate(race.startDate)} />
        )}
      </div>
    </div>
  );
}

/** The same date a year later, as a starting point for copying a race. */
function nextYearDate(startDate: string): string {
  const date = new Date(`${startDate}T12:00:00Z`);
  date.setUTCFullYear(date.getUTCFullYear() + 1);
  return date.toISOString().slice(0, 10);
}
