import type { DistanceUnit, Profile } from '@hamcomms/shared';
import { useState } from 'react';
import { Button, FormMessage, LedSwitch, Panel, Select } from '../../components/ui/index.ts';
import { ApiError } from '../../lib/api.ts';
import { usePlaceLookup } from '../../lib/events.ts';
import { useMapSource, usePlaceReverse } from '../../lib/maps.ts';
import { useUpdateProfile } from '../../lib/profile.ts';
import { browserDistanceUnit, toHomeLocation } from '../../lib/search.ts';
import { PlacePicker } from '../places/PlacePicker.tsx';

/**
 * FR-7.11–FR-7.13: home location (for distances only, stored to about 1 km,
 * never shown to others), miles or kilometres, and whether Event
 * Administrators can find you in the operator search.
 */
export function HomeLocationSection({ profile }: { profile: Profile }) {
  const update = useUpdateProfile();
  const lookup = usePlaceLookup();
  const mapSource = useMapSource();
  const reverse = usePlaceReverse();
  const [changing, setChanging] = useState(false);
  const [message, setMessage] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const save = (changes: Parameters<typeof update.mutate>[0], done: string) => {
    setMessage(null);
    update.mutate(changes, {
      onSuccess: () => setMessage({ tone: 'success', text: done }),
      onError: (e) =>
        setMessage({ tone: 'error', text: e instanceof ApiError ? e.message : 'Not saved.' }),
    });
  };
  const home = profile.homeLocation;

  return (
    <Panel heading="Location and search">
      {message && <FormMessage tone={message.tone}>{message.text}</FormMessage>}
      <div className="flex flex-col gap-2">
        <p className="label-caps text-text-soft">Home location</p>
        {home ? (
          <p>{home.label}</p>
        ) : (
          <p className="text-text-soft">Not set. Add it to see how far away events are.</p>
        )}
        <p className="text-sm text-text-soft">
          Used only to measure distances to events. It’s stored to about 1 km and never shown to
          anyone else; if you let Event Administrators find you, they see only your county or
          region.
        </p>
        {changing || !home ? (
          <PlacePicker
            label="Town, or postal code with country"
            lookup={lookup}
            map={{
              source: mapSource,
              reverse,
              hint: 'Or choose it on the map. Only a point about 1 km across is kept.',
            }}
            onChoose={(place) => {
              setChanging(false);
              save({ homeLocation: toHomeLocation(place) }, 'Home location saved.');
            }}
          />
        ) : (
          <div className="flex flex-wrap gap-3">
            <Button variant="secondary" onClick={() => setChanging(true)}>
              Change home location
            </Button>
            <Button
              variant="secondary"
              onClick={() => save({ homeLocation: null }, 'Home location removed.')}
            >
              Remove
            </Button>
          </div>
        )}
      </div>
      <Select
        label="Show distances in"
        value={profile.distanceUnit ?? ''}
        onChange={(e) =>
          save(
            { distanceUnit: (e.target.value || null) as DistanceUnit | null },
            'Distance units saved.',
          )
        }
        options={[
          {
            value: '',
            label: `Automatic (${browserDistanceUnit() === 'mi' ? 'miles' : 'kilometres'})`,
          },
          { value: 'mi', label: 'Miles' },
          { value: 'km', label: 'Kilometres' },
        ]}
      />
      <div className="flex flex-col gap-2">
        <LedSwitch
          label="Let Event Administrators find me in the operator search"
          checked={profile.operatorSearchOptIn}
          onChange={(on) =>
            save(
              { operatorSearchOptIn: on },
              on ? 'Event Administrators can now find you.' : 'You’re no longer in the search.',
            )
          }
        />
        <p className="text-sm text-text-soft">
          If on, Event Administrators looking for operators near their events see your name,
          callsign, county or region and the kinds of gear you have, never your contact details or
          home. They can ask HamComms to invite you to request their event. Needs a home location.
        </p>
      </div>
    </Panel>
  );
}
