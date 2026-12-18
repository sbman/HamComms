import {
  LICENCE_RESULT_LABELS,
  type CallsignChangeView,
  type GearItem,
  type Profile,
} from '@hamcomms/shared';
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
      api<{ profile: Profile; gear: GearItem[]; callsignHistory?: CallsignChangeView[] }>(
        `/api/v1/operators/${id}`,
        { signal },
      ),
  });

  const save = async (changes: ProfileChanges) => {
    await api<{ profile: Profile }>(`/api/v1/operators/${id}`, {
      method: 'PATCH',
      body: changes,
    });
    // Refetched, so a callsign change appears in the history.
    await queryClient.invalidateQueries({ queryKey: ['operator', id] });
    await queryClient.invalidateQueries({ queryKey: ['operators'] });
  };

  if (detail.isPending || settings.isPending) return <LoadingState />;
  if (detail.isError || settings.isError) {
    return (
      <ErrorState message="Couldn't load this person." onRetry={() => void detail.refetch()} />
    );
  }
  const { profile, gear, callsignHistory } = detail.data;

  return (
    <>
      <p className="mb-2">
        <Link to="/admin/operators" className="focus-ring text-sm text-accent-text underline">
          ← All operators
        </Link>
      </p>
      <PageHeader title={profile.callsign ?? profile.fullName}>
        {profile.callsign ? profile.fullName : null}
        {profile.previousCallsigns.length > 0 && (
          <> · formerly {profile.previousCallsigns.join(', ')}</>
        )}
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
        {callsignHistory && callsignHistory.length > 0 && (
          <CallsignHistory changes={callsignHistory} />
        )}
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
        {profile.kind === 'operator' && (
          <OperatorHistory userId={profile.id} name={profile.fullName} canAdd={canEdit} />
        )}
      </div>
    </>
  );
}

/** FR-7.14, FR-7.16: callsign changes and their licence checks, for Administrators. */
function CallsignHistory({ changes }: { changes: CallsignChangeView[] }) {
  return (
    <section aria-labelledby="callsign-history-heading" className="flex max-w-xl flex-col gap-3">
      <h2 id="callsign-history-heading" className="label-caps">
        Callsign history
      </h2>
      <ol className="flex flex-col gap-3">
        {changes.map((c) => (
          <li key={c.changedAt} className="lcd flex flex-col gap-1 p-4 text-sm">
            <p>
              <span className="font-readout">{c.oldCallsign}</span> →{' '}
              <span className="font-readout text-accent-text">{c.newCallsign}</span>
            </p>
            <p className="text-text-soft">
              {new Date(c.changedAt).toLocaleString()} · changed by {c.changedBy}
            </p>
            <p>
              Licence check:{' '}
              {c.licence.result ? LICENCE_RESULT_LABELS[c.licence.result] : 'waiting to run'}
              {c.licence.name && <> (licence name: {c.licence.name})</>}
              {c.licence.source && (
                <> · from {c.licence.source === 'callook' ? 'callook.info' : 'the FCC copy'}</>
              )}
            </p>
          </li>
        ))}
      </ol>
    </section>
  );
}
