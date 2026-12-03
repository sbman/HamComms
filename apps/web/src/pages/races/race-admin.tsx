import type { RaceDetail } from '@raceorg/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { Button, DisplayField, FormMessage } from '../../components/ui/index.ts';
import { api, ApiError } from '../../lib/api.ts';
import { RACES_KEY } from '../../lib/races.ts';
import { Section } from './race-parts.tsx';

/** Administrator-only: copy a race for next year (FR-4.10) or delete it (FR-4.1, FR-4.11). */
export function RaceAdminActions({ race, nextYear }: { race: RaceDetail; nextYear: string }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [name, setName] = useState(race.name);
  const [startDate, setStartDate] = useState(nextYear);
  const [error, setError] = useState<{ fields?: Record<string, string>; text: string } | null>(
    null,
  );
  const [busy, setBusy] = useState(false);

  const fail = (e: unknown) =>
    setError(
      e instanceof ApiError
        ? { text: e.message, fields: e.fields }
        : { text: 'The change could not be saved.' },
    );

  const copy = async () => {
    setError(null);
    setBusy(true);
    try {
      const { id } = await api<{ id: string }>(`/api/v1/races/${race.id}/copy`, {
        method: 'POST',
        body: { name: name.trim(), startDate },
      });
      await queryClient.invalidateQueries({ queryKey: RACES_KEY });
      await navigate(`/races/${id}`);
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    // FR-4.11: archiving (Phase 10) will be offered here as the way to keep history.
    if (
      !window.confirm(
        `Delete ${race.name}? Its stations, documentation and files are deleted too. This can’t be undone.`,
      )
    )
      return;
    setError(null);
    setBusy(true);
    try {
      await api(`/api/v1/races/${race.id}`, { method: 'DELETE' });
      queryClient.removeQueries({ queryKey: ['race', race.id] });
      await queryClient.invalidateQueries({ queryKey: RACES_KEY });
      await navigate('/races');
    } catch (e) {
      fail(e);
      setBusy(false);
    }
  };

  return (
    <Section title="Administration">
      {error && <FormMessage tone="error">{error.text}</FormMessage>}
      <form
        aria-label="Copy race"
        className="lcd flex flex-col gap-4 p-4"
        onSubmit={(event) => {
          event.preventDefault();
          void copy();
        }}
      >
        <p className="text-sm text-text-soft">
          Start a new race from this one, e.g. next year’s event. Stations (moved to the new dates),
          required gear, contacts, documentation, guidelines and files are copied. Coordinators and
          staffing are not.
        </p>
        <DisplayField
          label="New race name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          error={error?.fields?.name}
        />
        <DisplayField
          label="New first day"
          type="date"
          value={startDate}
          onChange={(e) => setStartDate(e.target.value)}
          error={error?.fields?.startDate}
        />
        <div>
          <Button type="submit" variant="secondary" disabled={busy || !name.trim()}>
            Copy race
          </Button>
        </div>
      </form>
      <div className="flex flex-col items-start gap-2">
        <Button variant="danger" disabled={busy} onClick={() => void remove()}>
          Delete race
        </Button>
      </div>
    </Section>
  );
}
