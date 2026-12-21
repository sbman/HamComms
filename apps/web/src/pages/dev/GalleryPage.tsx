import { useState, type ReactNode } from 'react';
import {
  Button,
  CallsignInput,
  DisplayField,
  PasswordField,
  EmptyState,
  ErrorState,
  GEAR_ICONS,
  AppIcon,
  Panel,
  APP_ICONS,
  GearIcon,
  LedSwitch,
  LoadingState,
  MapPointPicker,
  PointsMap,
  Readout,
  type LatLon,
  ReadoutItem,
  RotarySwitch,
  Select,
  SlotMeter,
  SMeter,
  Softkey,
  SoftkeyBar,
  StatusTag,
  Stepper,
  TextAreaField,
  ToggleChip,
  VfoKnob,
} from '../../components/ui/index.ts';
import { useMapSource } from '../../lib/maps.ts';
import { PageHeader } from '../PageHeader.tsx';

// Development only: every shared component, side by side in both themes
// (Phase 2 exit criterion). Not included in production builds.

const pad = (n: number) => String(n).padStart(2, '0');
const hourLabel = (index: number) => `${pad(4 + index)}:00`;

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3 border-t border-line-subtle pt-5">
      <h3 className="label-caps">{title}</h3>
      <div className="flex flex-wrap items-start gap-4">{children}</div>
    </section>
  );
}

function Specimens({ themeName }: { themeName: string }) {
  const [view, setView] = useState<'month' | 'list' | 'mine'>('month');
  const [share, setShare] = useState(true);
  const [slots, setSlots] = useState(3);
  const [modes, setModes] = useState<string[]>(['voice']);
  const [hour, setHour] = useState(6);
  const [key, setKey] = useState(0);

  return (
    <div className="flex flex-col gap-6">
      <Section title="Buttons">
        <Button>Request</Button>
        <Button variant="secondary">View docs</Button>
        <Button variant="danger">Withdraw</Button>
        <Button disabled>Submit AAR</Button>
      </Section>

      <Section title="Softkeys">
        <SoftkeyBar label={`Example softkeys (${themeName})`}>
          {['Roster', 'Gear', 'Print'].map((label, i) => (
            <Softkey
              key={label}
              fkey={`F${i + 1}`}
              label={label}
              active={key === i}
              onClick={() => setKey(i)}
            />
          ))}
        </SoftkeyBar>
      </Section>

      <Section title="Rotary band switch">
        <RotarySwitch
          label={`Calendar view (${themeName})`}
          value={view}
          onChange={setView}
          options={[
            { value: 'month', label: 'Month' },
            { value: 'list', label: 'List' },
            { value: 'mine', label: 'Mine' },
          ]}
        />
      </Section>

      <Section title="LED switch">
        <LedSwitch
          label="Share my contact info with my event team"
          checked={share}
          onChange={setShare}
        />
      </Section>

      <Section title="Fields">
        <div className="grid w-full gap-4 sm:grid-cols-2">
          <CallsignInput label="Callsign" defaultValue="N0CALL" />
          <Select
            label="T-shirt size"
            defaultValue="L"
            options={['S', 'M', 'L', 'XL', '2XL'].map((s) => ({ value: s, label: s }))}
          />
          <DisplayField
            label="Mobile phone"
            defaultValue="(555) 010-0100"
            hint="Shared only if you opt in."
          />
          <DisplayField label="Station name" defaultValue="" error="Enter a station name." />
          <PasswordField label="Password" hint="At least 12 characters." autoComplete="off" />
          <div className="sm:col-span-2">
            <TextAreaField label="Mailing address" defaultValue={'12 Ridge Road\nSomewhere'} />
          </div>
        </div>
      </Section>

      <Section title="Toggle chips">
        <div role="group" aria-label={`Modes (${themeName})`} className="flex flex-wrap gap-2">
          {['voice', 'packet', 'aprs', 'digital'].map((mode) => (
            <ToggleChip
              key={mode}
              pressed={modes.includes(mode)}
              onChange={(on) => setModes(on ? [...modes, mode] : modes.filter((m) => m !== mode))}
            >
              {mode}
            </ToggleChip>
          ))}
        </div>
      </Section>

      <Section title="Stepper">
        <Stepper
          label="Slots needed"
          value={slots}
          onChange={setSlots}
          min={1}
          max={20}
          decreaseLabel="Fewer slots"
          increaseLabel="More slots"
        />
      </Section>

      <Section title="Status tags">
        <StatusTag status="staffed" />
        <StatusTag status="short" missing={1} />
        <StatusTag status="unstaffed" />
        <StatusTag status="assigned" />
        <StatusTag status="archived" />
      </Section>

      <Section title="Meters">
        <div className="w-full max-w-sm">
          <SMeter filled={8} total={13} label="Slots filled" />
        </div>
        <SlotMeter filled={2} needed={3} />
        <SlotMeter filled={2} needed={2} />
        <SlotMeter filled={0} needed={3} />
      </Section>

      <Section title="Readout and VFO knob">
        <div className="flex w-full flex-col items-center gap-4">
          <div className="w-full max-w-sm">
            <Readout label="Time cursor" value={hourLabel(hour)}>
              <ReadoutItem label="On duty" value="6 / 11" />
            </Readout>
          </div>
          <VfoKnob
            label={`Time cursor (${themeName})`}
            value={hour}
            onChange={setHour}
            max={19}
            valueText={hourLabel}
            stepButtons={{
              decrease: '−1H',
              increase: '+1H',
              decreaseDescription: 'one hour earlier',
              increaseDescription: 'one hour later',
            }}
          />
        </div>
      </Section>

      <Section title="Gear icons">
        <div className="grid w-full grid-cols-4 gap-2 sm:grid-cols-8">
          {GEAR_ICONS.map((icon) => (
            <div
              key={icon.name}
              className="lcd flex flex-col items-center gap-2 px-1 py-3 text-accent-text"
            >
              <GearIcon name={icon.name} size={36} />
              <span className="text-center font-display text-[10px] font-semibold tracking-[0.04em] text-text uppercase">
                {icon.label}
              </span>
            </div>
          ))}
        </div>
      </Section>

      <Section title="Panels">
        <div className="flex w-full flex-col gap-4">
          <Panel
            heading="My groups"
            action={
              <a href="#panels" className="focus-ring text-accent-text underline">
                See all
              </a>
            }
          >
            <ul className="flex flex-col gap-2">
              <Panel variant="item" as="li" heading="Front Range Volunteers">
                <p>Team · Group Manager · 2 requests to join waiting</p>
              </Panel>
              <Panel variant="item" as="li" heading="Ridgeline Amateur Radio Club">
                <p>Verified club · Member</p>
              </Panel>
            </ul>
          </Panel>
          <Panel heading="A section with text only">
            <p>A section panel can hold paragraphs, forms or a table, as well as item panels.</p>
          </Panel>
        </div>
      </Section>

      <Section title="App icons">
        <div className="grid w-full grid-cols-4 gap-2 sm:grid-cols-8">
          {APP_ICONS.map((icon) => (
            <div
              key={icon.name}
              className="lcd flex flex-col items-center gap-2 px-1 py-3 text-accent-text"
            >
              <AppIcon name={icon.name} size={36} />
              <span className="text-center font-display text-[10px] font-semibold tracking-[0.04em] text-text uppercase">
                {icon.label}
              </span>
            </div>
          ))}
        </div>
      </Section>

      <Section title="States">
        <div className="flex w-full flex-col gap-3">
          <LoadingState />
          <EmptyState title="No requests yet">
            Requests appear here when operators ask to work this event.
          </EmptyState>
          <ErrorState message="The server didn't respond." onRetry={() => {}} />
        </div>
      </Section>
    </div>
  );
}

/** Maps follow the page's theme, not a panel's, so they are shown once. */
function MapSpecimens() {
  const source = useMapSource();
  const [point, setPoint] = useState<LatLon | null>({ latitude: 39.5501, longitude: -105.7821 });
  if (!source)
    return (
      <p className="text-text-soft">
        Maps are off: run <code>pnpm maps:dev-tiles</code> and set <code>MAP_TILES_FILE</code>.
      </p>
    );
  return (
    <div className="grid gap-6 xl:grid-cols-2">
      <MapPointPicker
        source={source}
        value={point}
        onChange={setPoint}
        label="Point picker specimen"
        hint="MapPointPicker: click, drag, or use the centre."
        context={[
          { id: 'nc', kind: 'faint', label: '00', latitude: 39.5503, longitude: -105.7801 },
        ]}
      />
      <PointsMap
        source={source}
        label="Points map specimen"
        markers={[
          { id: '0', kind: 'net', label: '00', latitude: 39.5503, longitude: -105.7801 },
          { id: '1', kind: 'station', label: '01', latitude: 39.5712, longitude: -105.7398 },
          { id: '3', kind: 'station', label: '03', latitude: 39.5205, longitude: -105.8104 },
        ]}
      />
    </div>
  );
}

export function GalleryPage() {
  return (
    <>
      <PageHeader title="Component gallery">
        Every shared component in dark and light mode. Development builds only.
      </PageHeader>
      <div className="grid gap-6 xl:grid-cols-2">
        {(['dark', 'light'] as const).map((theme) => (
          <div
            key={theme}
            data-theme={theme}
            className="rounded-md border border-line bg-bg p-5 text-text"
          >
            <h2 className="mb-4 font-display text-xl font-bold tracking-[0.06em] text-accent-text uppercase">
              {theme} mode
            </h2>
            <Specimens themeName={theme} />
          </div>
        ))}
      </div>
      <div className="mt-6 rounded-md border border-line bg-bg p-5 text-text">
        <h2 className="mb-4 font-display text-xl font-bold tracking-[0.06em] text-accent-text uppercase">
          Maps
        </h2>
        <MapSpecimens />
      </div>
    </>
  );
}
