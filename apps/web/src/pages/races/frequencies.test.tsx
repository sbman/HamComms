import type { RaceDetail, RaceFrequency } from '@raceorg/shared';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { expectNoAxeViolations } from '../../test/axe.ts';
import { fakeApi, json, signedInAs, testUser } from '../../test/fake-api.ts';
import { renderApp } from '../../test/render-app.tsx';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const RACE_ID = '0198a000-0000-7000-8000-0000000000a1';
const race = (manage: boolean): RaceDetail => ({
  id: RACE_ID,
  name: 'Ridgeline 100K',
  startDate: '2027-06-14',
  endDate: '2027-06-14',
  timeZone: 'America/Denver',
  venue: null,
  status: 'open',
  stationCount: 0,
  slotCount: 0,
  myRoles: manage ? ['coordinator'] : [],
  myRequest: null,
  trackingSystem: null,
  archived: false,
  contacts: [],
  coordinators: [],
  organizers: [],
  permissions: {
    manage,
    administer: false,
    linkOrganizers: false,
    viewStaffing: false,
    viewTeam: false,
  },
});
const repeater: RaceFrequency = {
  id: 'f1',
  name: 'County repeater',
  priority: 'backup',
  kind: 'repeater',
  mode: 'fm',
  frequencyHz: 147_240_000,
  offsetHz: 600_000,
  toneMode: 'tone',
  ctcss: '100.0',
  dcsCode: null,
  callsign: 'N0RPT',
  notes: 'Linked to the hospital net.',
};

function handlers(manage: boolean, extra: Parameters<typeof fakeApi>[0] = {}) {
  return {
    ...signedInAs(testUser({ coordinatorRaceIds: manage ? [RACE_ID] : [] })),
    [`GET /api/v1/races/${RACE_ID}`]: json({ race: race(manage) }),
    [`GET /api/v1/races/${RACE_ID}/frequencies`]: json({ frequencies: [repeater] }),
    ...extra,
  };
}

describe('race frequencies (FR-4.12)', () => {
  it('operators see each frequency with its radio settings and notes', async () => {
    fakeApi(handlers(false));
    const { container } = renderApp(`/races/${RACE_ID}/frequencies`);

    const card = within(await screen.findByRole('list', { name: 'Frequencies' }));
    expect(card.getByText('Backup')).toBeInTheDocument();
    expect(card.getByText('147.240')).toBeInTheDocument();
    expect(card.getByText(/Offset \+0\.600 MHz · transmit on 147\.840/)).toBeInTheDocument();
    expect(card.getByText('Repeater · FM · PL 100.0 · N0RPT')).toBeInTheDocument();
    expect(card.getByText('Linked to the hospital net.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add frequency' })).not.toBeInTheDocument();
    await expectNoAxeViolations(container);
  });

  it('a race manager adds a repeater with an offset and PL tone', async () => {
    let sent: unknown;
    fakeApi(
      handlers(true, {
        [`POST /api/v1/races/${RACE_ID}/frequencies`]: (body) => {
          sent = body;
          return Response.json({ id: 'f2' }, { status: 201 });
        },
      }),
    );
    const user = userEvent.setup();
    const { container } = renderApp(`/races/${RACE_ID}/frequencies`);

    await user.click(await screen.findByRole('button', { name: 'Add frequency' }));
    const form = within(screen.getByRole('form', { name: 'Add a frequency' }));
    await user.type(form.getByLabelText('Name or use (optional)'), 'Course net');
    await user.click(form.getByRole('radio', { name: 'Repeater' }));
    await user.type(form.getByLabelText('Output frequency (MHz)'), '147.24');
    await user.type(form.getByLabelText('Offset (MHz)'), '+0.6');
    expect(form.getByText('Operators transmit on 147.840 MHz.')).toBeInTheDocument();
    await user.selectOptions(form.getByLabelText('Tone'), 'tone');
    await user.click(form.getByRole('button', { name: 'Add frequency' }));
    expect(await form.findByText('Choose a tone.')).toBeInTheDocument();

    await user.selectOptions(form.getByLabelText('CTCSS (PL) tone, Hz'), '100.0');
    await expectNoAxeViolations(container);
    await user.click(form.getByRole('button', { name: 'Add frequency' }));
    await vi.waitFor(() =>
      expect(sent).toMatchObject({
        name: 'Course net',
        priority: 'primary',
        kind: 'repeater',
        frequency: '147.24',
        offset: '+0.6',
        toneMode: 'tone',
        ctcss: '100.0',
      }),
    );
  });

  it('edits a frequency in place', async () => {
    let sent: unknown;
    fakeApi(
      handlers(true, {
        [`PUT /api/v1/races/${RACE_ID}/frequencies/f1`]: (body) => {
          sent = body;
          return Response.json({ ok: true });
        },
      }),
    );
    const user = userEvent.setup();
    renderApp(`/races/${RACE_ID}/frequencies`);
    await user.click(await screen.findByRole('button', { name: 'Edit County repeater' }));
    const form = within(screen.getByRole('form', { name: 'Change County repeater' }));
    expect(form.getByLabelText('Offset (MHz)')).toHaveValue('+0.600');
    await user.selectOptions(form.getByLabelText('Priority'), 'secondary');
    await user.click(form.getByRole('button', { name: 'Save frequency' }));
    await vi.waitFor(() =>
      expect(sent).toMatchObject({ priority: 'secondary', offset: '+0.600', callsign: 'N0RPT' }),
    );
  });
});
