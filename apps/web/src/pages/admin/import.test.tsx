import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { expectNoAxeViolations } from '../../test/axe.ts';
import { fakeApi, json, signedInAs, testUser } from '../../test/fake-api.ts';
import { renderApp } from '../../test/render-app.tsx';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Import people (FR-16.2)', () => {
  it('FR-16.2 reads a CSV, previews each row, and sends the invitations', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const calls: { send: boolean; rows: unknown[] }[] = [];
    fakeApi({
      ...signedInAs(testUser({ isAdmin: true })),
      'GET /api/v1/groups': json({ groups: [] }),
      'POST /api/v1/invitations/import': (body) => {
        const b = body as { send: boolean; rows: unknown[] };
        calls.push(b);
        return Response.json({
          rows: [
            {
              line: 2,
              email: 'parker@example.org',
              fullName: 'Parker Operator',
              outcome: 'invite',
              message: null,
            },
            {
              line: 3,
              email: 'member@example.org',
              fullName: 'Already Here',
              outcome: 'member',
              message: 'Already has an account.',
            },
          ],
          sent: b.send ? 1 : 0,
        });
      },
    });
    const { container } = renderApp('/admin/import');
    const file = new File(
      [
        'Name,Email,Callsign\nParker Operator,parker@example.org,N0PAR\nAlready Here,member@example.org,\n',
      ],
      'roster.csv',
      { type: 'text/csv' },
    );
    await userEvent.upload(await screen.findByLabelText('CSV file'), file);
    expect(await screen.findByText('2 people in the file.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Check the file' }));
    const table = await screen.findByRole('table');
    expect(within(table).getByText('Will be invited')).toBeInTheDocument();
    expect(within(table).getByText('Skipped: already a member')).toBeInTheDocument();
    expect(calls[0]).toMatchObject({
      send: false,
      rows: [
        { fullName: 'Parker Operator', email: 'parker@example.org', callsign: 'N0PAR' },
        expect.anything(),
      ],
    });
    await expectNoAxeViolations(container);
    await userEvent.click(screen.getByRole('button', { name: 'Send 1 invitation' }));
    expect(await screen.findByText('Sent 1 invitation.')).toBeInTheDocument();
    await waitFor(() => expect(calls[1]?.send).toBe(true));
  });

  it('FR-16.2 explains a file without the needed columns', async () => {
    fakeApi({
      ...signedInAs(testUser({ isAdmin: true })),
      'GET /api/v1/groups': json({ groups: [] }),
    });
    renderApp('/admin/import');
    const file = new File(['who,where\na,b\n'], 'bad.csv', { type: 'text/csv' });
    await userEvent.upload(await screen.findByLabelText('CSV file'), file);
    expect(await screen.findByText(/must name the columns/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Check the file' })).toBeDisabled();
  });
});
