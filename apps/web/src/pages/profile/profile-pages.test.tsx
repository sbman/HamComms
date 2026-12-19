import type { GearItem, Profile } from '@hamcomms/shared';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { expectNoAxeViolations } from '../../test/axe.ts';
import { fakeApi, json, signedInAs, testUser } from '../../test/fake-api.ts';
import { renderApp } from '../../test/render-app.tsx';

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
  document.documentElement.removeAttribute('data-theme');
});

const settings = json({
  organizationName: 'County ARES',
  tshirtSizes: ['M', 'L', 'XL'],
  defaultTimeZone: 'UTC',
});

function profile(overrides: Partial<Profile> = {}): Profile {
  return {
    id: 'user-1',
    email: 'parker@example.org',
    kind: 'operator',
    fullName: 'Parker Operator',
    callsign: 'N2OPA',
    mobilePhone: '(555) 010-0101',
    secondaryPhone: null,
    mailingAddress: null,
    tshirtSize: null,
    licenseClass: null,
    emergencyContactName: null,
    emergencyContactPhone: null,
    contactSharing: false,
    groupContactSharing: false,
    themePreference: 'system',
    previousCallsigns: [],
    homeLocation: null,
    distanceUnit: null,
    operatorSearchOptIn: false,
    ...overrides,
  };
}

const bodyOf = (api: ReturnType<typeof fakeApi>, method: string, path: string) =>
  JSON.parse(
    String(
      api.mock.calls.find(
        ([url, init]) => String(url).endsWith(path) && init?.method === method,
      )?.[1]?.body,
    ),
  );

describe('profile details (FR-7)', () => {
  it('FR-7.17 FR-7.18 four sections; the sign-in email only under Security and data', async () => {
    fakeApi({
      ...signedInAs(testUser({ email: 'parker@example.org' })),
      'GET /api/v1/profile': json({ profile: profile() }),
      'GET /api/v1/settings': settings,
      'GET /api/v1/event-admin': json({ error: { code: 'NOT_FOUND', message: 'x' } }, 404),
      'GET /api/v1/auth/email-change': json({ pending: null }),
    });
    const { router, unmount } = renderApp('/profile');
    const keys = await screen.findByRole('group', { name: 'Profile sections' });
    expect(
      within(keys)
        .getAllByRole('link')
        .map((l) => l.textContent),
    ).toEqual(['F1Details', 'F2Gear', 'F3Location and search', 'F4Security and data']);
    await screen.findByLabelText('Full name');
    expect(screen.queryByText('parker@example.org')).toBeNull();
    expect(screen.queryByLabelText('Email (sign-in)')).toBeNull();

    await userEvent.click(within(keys).getByRole('link', { name: /Security and data/ }));
    expect(router.state.location.pathname).toBe('/profile/security');
    expect(await screen.findByRole('region', { name: 'Your data' })).toBeInTheDocument();
    expect(screen.getAllByText('parker@example.org').length).toBeGreaterThan(0);
    unmount();

    renderApp('/profile/location');
    expect(await screen.findByRole('region', { name: 'Location and search' })).toBeInTheDocument();
  });

  it('FR-7.19 Event Organizers may add a callsign', async () => {
    const api = fakeApi({
      ...signedInAs(testUser({ kind: 'organizer', callsign: null })),
      'GET /api/v1/profile': json({ profile: profile({ kind: 'organizer', callsign: null }) }),
      'GET /api/v1/settings': settings,
      'PATCH /api/v1/profile': (body) =>
        Response.json({ profile: { ...profile({ kind: 'organizer' }), ...(body as object) } }),
    });
    renderApp('/profile');
    const field = await screen.findByLabelText('Callsign (optional)');
    await userEvent.type(field, 'n0org');
    await userEvent.click(screen.getByRole('button', { name: 'Save profile' }));
    await waitFor(() =>
      expect(bodyOf(api, 'PATCH', '/api/v1/profile')).toMatchObject({ callsign: 'N0ORG' }),
    );
  });

  it('FR-7.17 Event Organizers have Details and Security and data', async () => {
    fakeApi({
      ...signedInAs(testUser({ kind: 'organizer', callsign: null })),
      'GET /api/v1/profile': json({ profile: profile({ kind: 'organizer', callsign: null }) }),
      'GET /api/v1/settings': settings,
    });
    renderApp('/profile');
    const keys = await screen.findByRole('group', { name: 'Profile sections' });
    expect(
      within(keys)
        .getAllByRole('link')
        .map((l) => l.textContent),
    ).toEqual(['F1Details', 'F2Security and data']);
  });

  it('FR-7.5 FR-7.9 an operator edits their details and contact-sharing choice', async () => {
    const api = fakeApi({
      ...signedInAs(testUser()),
      'GET /api/v1/profile': json({ profile: profile() }),
      'GET /api/v1/settings': settings,
      'PATCH /api/v1/profile': (body) =>
        Response.json({ profile: { ...profile(), ...(body as object) } }),
    });
    const { container } = renderApp('/profile');

    const name = await screen.findByLabelText('Full name');
    await userEvent.clear(name);
    await userEvent.type(name, 'Parker Q. Operator');
    await userEvent.selectOptions(screen.getByLabelText('T-shirt size'), 'XL');
    await userEvent.click(
      screen.getByRole('switch', { name: 'Share my phone and email with my event team' }),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Save profile' }));

    expect(await screen.findByText('Profile saved.')).toBeInTheDocument();
    expect(bodyOf(api, 'PATCH', '/api/v1/profile')).toMatchObject({
      fullName: 'Parker Q. Operator',
      tshirtSize: 'XL',
      contactSharing: true,
      secondaryPhone: null,
    });
    expect(bodyOf(api, 'PATCH', '/api/v1/profile')).not.toHaveProperty('email');
    await expectNoAxeViolations(container);
  });

  it('FR-7.4 picks a U.S. license class or enters another', async () => {
    const api = fakeApi({
      ...signedInAs(testUser()),
      'GET /api/v1/profile': json({ profile: profile({ licenseClass: 'Foundation' }) }),
      'GET /api/v1/settings': settings,
      'PATCH /api/v1/profile': (body) =>
        Response.json({ profile: { ...profile(), ...(body as object) } }),
    });
    renderApp('/profile');

    // A non-U.S. class shows as "Other" with the text field filled in.
    const licenseClass = await screen.findByLabelText('License class (optional)');
    expect(licenseClass).toHaveValue('__other__');
    expect(screen.getByLabelText('License class (other)')).toHaveValue('Foundation');

    await userEvent.selectOptions(licenseClass, 'General');
    expect(screen.queryByLabelText('License class (other)')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Save profile' }));

    expect(await screen.findByText('Profile saved.')).toBeInTheDocument();
    expect(bodyOf(api, 'PATCH', '/api/v1/profile')).toMatchObject({ licenseClass: 'General' });
  });

  it('shows the server’s field errors next to the field', async () => {
    fakeApi({
      ...signedInAs(testUser()),
      'GET /api/v1/profile': json({ profile: profile() }),
      'GET /api/v1/settings': settings,
      'PATCH /api/v1/profile': json(
        {
          error: {
            code: 'CALLSIGN_TAKEN',
            message: 'That callsign is taken.',
            fields: { callsign: 'Already registered.' },
          },
        },
        409,
      ),
    });
    renderApp('/profile');

    await userEvent.click(await screen.findByRole('button', { name: 'Save profile' }));

    expect(await screen.findByText('Already registered.')).toBeInTheDocument();
    expect(screen.getByLabelText('Callsign')).toHaveAttribute('aria-invalid', 'true');
  });

  it('FR-1.8 Event Organizers see only name and phone, and no gear section', async () => {
    fakeApi({
      ...signedInAs(testUser({ kind: 'organizer', callsign: null })),
      'GET /api/v1/profile': json({ profile: profile({ kind: 'organizer', callsign: null }) }),
      'GET /api/v1/settings': settings,
    });
    renderApp('/profile');

    expect(await screen.findByLabelText('Full name')).toBeInTheDocument();
    expect(screen.queryByLabelText('Callsign')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('T-shirt size')).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Gear/ })).not.toBeInTheDocument();
  });

  it('applies the saved theme on sign-in and saves a new choice to the profile', async () => {
    const api = fakeApi({
      ...signedInAs(testUser({ themePreference: 'light' })),
      'GET /api/v1/profile': json({ profile: profile({ themePreference: 'light' }) }),
      'GET /api/v1/settings': settings,
      'PATCH /api/v1/profile': (body) =>
        Response.json({ profile: { ...profile(), ...(body as object) } }),
    });
    renderApp('/home');

    await screen.findByRole('heading', { name: 'My assignments' });
    await waitFor(() => expect(document.documentElement).toHaveAttribute('data-theme', 'light'));

    await userEvent.click(screen.getByRole('button', { name: 'Dark' }));
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
    expect(bodyOf(api, 'PATCH', '/api/v1/profile')).toEqual({ themePreference: 'dark' });
  });
});

describe('gear (FR-8)', () => {
  const categories = json({
    categories: [
      {
        id: '0198a000-0000-7000-8000-000000000001',
        name: 'VHF/UHF mobile radio',
        icon: 'mobile-rig',
        isRadio: true,
        sortOrder: 10,
        archived: false,
      },
      {
        id: '0198a000-0000-7000-8000-000000000002',
        name: 'Battery',
        icon: 'battery',
        isRadio: false,
        sortOrder: 20,
        archived: false,
      },
    ],
  });
  const radio: GearItem = {
    id: 'g1',
    categoryId: '0198a000-0000-7000-8000-000000000001',
    categoryName: 'VHF/UHF mobile radio',
    icon: 'mobile-rig',
    isRadio: true,
    description: 'Dual-band mobile',
    quantity: 1,
    notes: null,
    bandCodes: ['2m', '70cm'],
    otherBands: '220 MHz',
    modes: ['voice', 'aprs'],
    powerWatts: 50,
  };

  it('lists gear with icons and capabilities', async () => {
    fakeApi({
      ...signedInAs(testUser()),
      'GET /api/v1/gear': json({
        items: [
          radio,
          {
            ...radio,
            id: 'g2',
            categoryId: '0198a000-0000-7000-8000-000000000002',
            categoryName: 'Battery',
            icon: 'battery',
            isRadio: false,
            description: null,
            bandCodes: [],
            otherBands: null,
            modes: [],
            powerWatts: null,
          },
        ],
      }),
      'GET /api/v1/gear-categories': categories,
    });
    const { container } = renderApp('/profile/gear');

    const list = await screen.findByRole('list', { name: 'My gear' });
    expect(within(list).getByText('Dual-band mobile', { selector: 'p' })).toBeInTheDocument();
    expect(within(list).getByText('2 m, 70 cm, 220 MHz · Voice, APRS · 50 W')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Gear/ })).toHaveAttribute('aria-current', 'page');
    // Without a description, an item is called by its category.
    expect(within(list).getByText('Battery', { selector: 'p' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Edit Battery' })).toBeInTheDocument();
    await expectNoAxeViolations(container);
  });

  it('FR-8.4 adds an item', async () => {
    const api = fakeApi({
      ...signedInAs(testUser()),
      'GET /api/v1/gear': json({ items: [] }),
      'GET /api/v1/gear-categories': categories,
      'POST /api/v1/gear': json({ id: 'new' }, 201),
    });
    renderApp('/profile/gear');

    await userEvent.click(await screen.findByRole('button', { name: 'Add gear' }));
    const form = screen.getByRole('form', { name: 'Add gear' });
    await userEvent.selectOptions(within(form).getByLabelText('Category'), 'Battery');
    // Bands, modes and power are for radios only (FR-8.3).
    expect(within(form).queryByLabelText('Power output (watts)')).not.toBeInTheDocument();
    expect(within(form).queryByRole('group', { name: 'Modes' })).not.toBeInTheDocument();
    await userEvent.type(within(form).getByLabelText('Description (optional)'), '100 Ah LiFePO4');
    await userEvent.click(within(form).getByRole('button', { name: 'One more' }));
    await userEvent.click(within(form).getByRole('button', { name: 'Add to my gear' }));

    await screen.findByRole('button', { name: 'Add gear' }); // form closed
    expect(bodyOf(api, 'POST', '/api/v1/gear')).toEqual({
      categoryId: '0198a000-0000-7000-8000-000000000002',
      description: '100 Ah LiFePO4',
      quantity: 2,
      notes: null,
      bandCodes: [],
      otherBands: null,
      modes: [],
      powerWatts: null,
    });
  });

  it('checks the form before saving', async () => {
    fakeApi({
      ...signedInAs(testUser()),
      'GET /api/v1/gear': json({ items: [] }),
      'GET /api/v1/gear-categories': categories,
    });
    renderApp('/profile/gear');

    await userEvent.click(await screen.findByRole('button', { name: 'Add gear' }));
    await userEvent.click(screen.getByRole('button', { name: 'Add to my gear' }));
    expect(await screen.findByText('Choose a category.')).toBeInTheDocument();

    await userEvent.selectOptions(screen.getByLabelText('Category'), 'VHF/UHF mobile radio');
    await userEvent.type(screen.getByLabelText('Power output (watts)'), 'lots');
    await userEvent.click(screen.getByRole('button', { name: 'Add to my gear' }));
    await waitFor(() =>
      expect(screen.getByLabelText('Power output (watts)')).toHaveAttribute('aria-invalid', 'true'),
    );
  });

  it('FR-8.3 records bands for a radio', async () => {
    const api = fakeApi({
      ...signedInAs(testUser()),
      'GET /api/v1/gear': json({ items: [] }),
      'GET /api/v1/gear-categories': categories,
      'POST /api/v1/gear': json({ id: 'new' }, 201),
    });
    const { container } = renderApp('/profile/gear');

    await userEvent.click(await screen.findByRole('button', { name: 'Add gear' }));
    const form = screen.getByRole('form', { name: 'Add gear' });
    await userEvent.selectOptions(within(form).getByLabelText('Category'), 'VHF/UHF mobile radio');
    await userEvent.type(within(form).getByLabelText('Description (optional)'), 'Dual-band mobile');
    const vhf = within(form).getByRole('group', { name: 'VHF/UHF bands' });
    await userEvent.click(within(vhf).getByRole('button', { name: '2 m' }));
    await userEvent.click(within(vhf).getByRole('button', { name: '70 cm' }));
    await userEvent.click(within(form).getByRole('button', { name: 'Voice' }));
    await userEvent.type(within(form).getByLabelText('Power output (watts)'), '50');
    await expectNoAxeViolations(container);
    await userEvent.click(within(form).getByRole('button', { name: 'Add to my gear' }));

    await screen.findByRole('button', { name: 'Add gear' });
    expect(bodyOf(api, 'POST', '/api/v1/gear')).toMatchObject({
      bandCodes: ['2m', '70cm'],
      otherBands: null,
      modes: ['voice'],
      powerWatts: 50,
    });
  });

  it('edits and removes an item', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    const api = fakeApi({
      ...signedInAs(testUser()),
      'GET /api/v1/gear': json({ items: [radio] }),
      'GET /api/v1/gear-categories': categories,
      'PUT /api/v1/gear/g1': json({ ok: true }),
      'DELETE /api/v1/gear/g1': json({ ok: true }),
    });
    renderApp('/profile/gear');

    await userEvent.click(await screen.findByRole('button', { name: 'Edit Dual-band mobile' }));
    await userEvent.click(screen.getByRole('button', { name: 'APRS' })); // turn APRS off
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await screen.findByRole('button', { name: 'Remove Dual-band mobile' });
    expect(bodyOf(api, 'PUT', '/api/v1/gear/g1').modes).toEqual(['voice']);

    await userEvent.click(screen.getByRole('button', { name: 'Remove Dual-band mobile' }));
    expect(confirm).toHaveBeenCalled();
    expect(api.mock.calls.some(([, init]) => init?.method === 'DELETE')).toBe(true);
  });
});
