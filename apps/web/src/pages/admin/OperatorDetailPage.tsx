import type { GearItem, Profile } from '@hamcomms/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useParams } from 'react-router';
import { EmptyState, ErrorState, LoadingState } from '../../components/ui/index.ts';
import { api } from '../../lib/api.ts';
import { useSession } from '../../lib/auth.ts';
import { useSettings, type ProfileChanges } from '../../lib/profile.ts';
import { PageHeader } from '../PageHeader.tsx';
import { OperatorHistory } from './OperatorHistory.tsx';
import { GearCard } from '../profile/gear-parts.tsx';
import { ProfileForm } from '../profile/ProfileForm.tsx';

/** What an event manager may see of an operator in their events (FR-7.7), read-only. */
function ProfileSummary({ profile }: { profile: Profile }) {
  const rows: [string, string | null][] = [
    ['Email', profile.email],
    ['Mobile phone', profile.mobilePhone],
    ['Other phone', profile.secondaryPhone],
    ['License class', profile.licenseClass],
    ['T-shirt size', profile.tshirtSize],
    ['Emergency contact', profile.emergencyContactName],
    ['Emergency contact phone', profile.emergencyContactPhone],
  ];
  return (
    <dl className="lcd flex flex-col gap-3 p-4">
      {rows.map(([term, value]) => (
        <div key={term} className="flex flex-col gap-0.5 sm:flex-row sm:gap-4">
          <dt className="label-caps sm:w-48 sm:shrink-0">{term}</dt>
          <dd>{value ?? '—'}</dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * FR-7.6, FR-7.7, FR-8.5: someone's profile and gear. Administrators edit it;
 * event managers see the operators involved in their events, read-only.
 */
export function OperatorDetailPage() {
  const { id = '' } = useParams();
  const { data: user } = useSession();
  const canEdit = user?.isAdmin === true;
  const queryClient = useQueryClient();
  const settings = useSettings();
  const detail = useQuery({
    queryKey: ['operator', id],
    queryFn: ({ signal }) =>
      api<{ profile: Profile; gear: GearItem[] }>(`/api/v1/operators/${id}`, { signal }),
  });

  const save = async (changes: ProfileChanges) => {
    const { profile } = await api<{ profile: Profile }>(`/api/v1/operators/${id}`, {
      method: 'PATCH',
      body: changes,
    });
    queryClient.setQueryData(['operator', id], (old: { gear: GearItem[] } | undefined) => ({
      gear: old?.gear ?? [],
      profile,
    }));
    await queryClient.invalidateQueries({ queryKey: ['operators'] });
  };

  if (detail.isPending || settings.isPending) return <LoadingState />;
  if (detail.isError || settings.isError) {
    return (
      <ErrorState message="Couldn't load this person." onRetry={() => void detail.refetch()} />
    );
  }
  const { profile, gear } = detail.data;

  return (
    <>
      <p className="mb-2">
        <Link to="/admin/operators" className="focus-ring text-sm text-accent-text underline">
          ← All operators
        </Link>
      </p>
      <PageHeader title={profile.callsign ?? profile.fullName}>
        {profile.callsign ? profile.fullName : null}
      </PageHeader>
      <div className="grid gap-10 xl:grid-cols-2">
        <div className="max-w-xl">
          {canEdit ? (
            <ProfileForm
              key={profile.id}
              profile={profile}
              tshirtSizes={settings.data.tshirtSizes}
              onSave={save}
              allowEmail
            />
          ) : (
            <ProfileSummary profile={profile} />
          )}
        </div>
        {profile.kind === 'operator' && (
          <section aria-labelledby="gear-heading" className="flex max-w-xl flex-col gap-3">
            <h2 id="gear-heading" className="label-caps">
              Gear
            </h2>
            {gear.length === 0 ? (
              <EmptyState title="No gear listed" />
            ) : (
              <ul aria-label={`Gear of ${profile.fullName}`} className="flex flex-col gap-3">
                {gear.map((item) => (
                  <GearCard key={item.id} item={item} />
                ))}
              </ul>
            )}
          </section>
        )}
        {canEdit && profile.kind === 'operator' && (
          <OperatorHistory userId={profile.id} name={profile.fullName} />
        )}
      </div>
    </>
  );
}
