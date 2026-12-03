import { useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router';
import { LoadingState } from '../../components/ui/index.ts';
import { api } from '../../lib/api.ts';
import { useSettings } from '../../lib/profile.ts';
import { RACES_KEY } from '../../lib/races.ts';
import { PageHeader } from '../PageHeader.tsx';
import { RaceForm } from './race-parts.tsx';

/** FR-4.1: an Administrator creates a race. */
export function RaceCreatePage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const settings = useSettings();
  if (settings.isPending) return <LoadingState />;
  const today = new Date().toISOString().slice(0, 10);

  return (
    <>
      <p className="mb-2">
        <Link to="/races" className="focus-ring text-sm text-accent-text underline">
          ← All races
        </Link>
      </p>
      <PageHeader title="New race">
        Start with the details; add stations and documentation next.
      </PageHeader>
      <RaceForm
        initial={{
          name: '',
          startDate: today,
          endDate: today,
          timeZone: settings.data?.defaultTimeZone ?? 'UTC',
          venue: '',
          trackingSystem: '',
          status: 'planned',
        }}
        canCancel={false}
        submitLabel="Create race"
        onSave={async (race) => {
          const { id } = await api<{ id: string }>('/api/v1/races', { method: 'POST', body: race });
          await queryClient.invalidateQueries({ queryKey: RACES_KEY });
          await navigate(`/races/${id}`);
        }}
      />
    </>
  );
}
